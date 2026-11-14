import Foundation
import NitroModules
import AVFoundation
import OSLog

private let sttLog = Logger(subsystem: "com.nitrovoice", category: "STT")

class HybridSTT: HybridSTTSpec, @unchecked Sendable {

  // MARK: - State

  private var onlineRecognizer: OpaquePointer?
  private var onlineStream: OpaquePointer?
  private var offlineRecognizer: OpaquePointer?
  private var vad: OpaquePointer?
  private var audioCapture: AudioCapture?
  private var isRunning = false
  private var modelConfig: STTConfig?

  // Callbacks stored for the active session
  private var onPartialCallback: ((String) -> Void)?
  private var onFinalCallback: ((String) -> Void)?
  private var onTranscriptCallback: ((String) -> Void)?

  // Audio processing queue. Every native handle below is created, used and
  // destroyed on this queue — sherpa dereferences these pointers without
  // validating them, so freeing one mid-decode is a SIGSEGV, not an exception.
  private let processingQueue = DispatchQueue(label: "com.nitrovoice.stt.processing", qos: .userInteractive)

  // Accumulates resampled samples until we have a full VAD window. sherpa makes
  // one speech/non-speech decision per AcceptWaveform call, so audio has to be
  // fed exactly one window at a time.
  private var vadBuffer: [Float] = []
  private var vadWindowSize = 512

  // Throttle audio-chunk logs to once per second
  private var lastAudioLogTime: Date = .distantPast
  private var chunksSinceLastLog = 0

  private static let streamingTypes: Set<STTModelType> = [
    .transducer, .nemoTransducer, .paraformer, .nemoCtc, .zipformer2Ctc, .toneCtc,
  ]
  private static let streamingOnlyTypes: Set<STTModelType> = [.zipformer2Ctc, .toneCtc]

  // MARK: - Initialize

  func initialize(config: STTConfig) throws -> Promise<Void> {
    return Promise.async {
      sttLog.info("initialize — modelDir: \(config.modelDir), type: \(String(describing: config.type))")
      self.modelConfig = config
    }
  }

  // MARK: - Streaming Mode

  func startStreaming(
    onPartial: @escaping (_ text: String) -> Void,
    onFinal: @escaping (_ text: String) -> Void
  ) throws -> Promise<Void> {
    return Promise.async {
      guard let config = self.modelConfig else {
        throw NSError(domain: "STT", code: 1, userInfo: [NSLocalizedDescriptionKey: "Not initialized. Call initialize() first."])
      }
      guard Self.streamingTypes.contains(config.type) else {
        throw NSError(domain: "STT", code: 2, userInfo: [NSLocalizedDescriptionKey: "Model type '\(config.type)' is offline-only — use startVADGated() instead of startStreaming()."])
      }

      // Stop feeding, then release any previous session.
      self.isRunning = false
      self.releaseAllHandles()

      self.onPartialCallback = onPartial
      self.onFinalCallback = onFinal

      let modelDir = config.modelDir
      let files = config.files
      func path(_ override: String?, _ fallback: String) -> String {
        return "\(modelDir)/\(override ?? fallback)"
      }

      var recognizerConfig = SherpaOnnxOnlineRecognizerConfig()
      recognizerConfig.feat_config.sample_rate = 16000
      recognizerConfig.feat_config.feature_dim = 80
      recognizerConfig.decoding_method = Self.toCString("greedy_search")
      recognizerConfig.enable_endpoint = 1
      recognizerConfig.rule1_min_trailing_silence = 2.4
      recognizerConfig.rule2_min_trailing_silence = 1.2
      recognizerConfig.rule3_min_utterance_length = 20.0
      recognizerConfig.model_config.num_threads = Int32(config.numThreads ?? 2)
      recognizerConfig.model_config.provider = Self.toCString((config.provider ?? .cpu).stringValue)
      recognizerConfig.model_config.debug = 0
      recognizerConfig.model_config.tokens = Self.toCString(path(files?.tokens, "tokens.txt"))

      switch config.type {
      case .transducer, .nemoTransducer:
        recognizerConfig.model_config.transducer.encoder = Self.toCString(path(files?.encoder, "encoder.onnx"))
        recognizerConfig.model_config.transducer.decoder = Self.toCString(path(files?.decoder, "decoder.onnx"))
        recognizerConfig.model_config.transducer.joiner = Self.toCString(path(files?.joiner, "joiner.onnx"))
        // NeMo transducers (Parakeet TDT, Nemotron streaming) share the transducer
        // file layout; only model_type selects NeMo's decoding path.
        if config.type == .nemoTransducer {
          recognizerConfig.model_config.model_type = Self.toCString("nemo_transducer")
        }
      case .paraformer:
        recognizerConfig.model_config.paraformer.encoder = Self.toCString(path(files?.encoder, "encoder.onnx"))
        recognizerConfig.model_config.paraformer.decoder = Self.toCString(path(files?.decoder, "decoder.onnx"))
      case .nemoCtc:
        recognizerConfig.model_config.nemo_ctc.model = Self.toCString(path(files?.model, "model.onnx"))
      case .zipformer2Ctc:
        recognizerConfig.model_config.zipformer2_ctc.model = Self.toCString(path(files?.model, "model.onnx"))
      case .toneCtc:
        // NB: the C API spells this `t_one_ctc`; the Kotlin API calls it `toneCtc`.
        recognizerConfig.model_config.t_one_ctc.model = Self.toCString(path(files?.model, "model.onnx"))
      default:
        throw NSError(domain: "STT", code: 2, userInfo: [NSLocalizedDescriptionKey: "Model type '\(config.type)' is offline-only — use startVADGated() instead of startStreaming()."])
      }

      guard let recognizer = SherpaOnnxCreateOnlineRecognizer(&recognizerConfig) else {
        throw NSError(domain: "STT", code: 3, userInfo: [NSLocalizedDescriptionKey: "Failed to create the streaming recognizer from the model files in \(modelDir)."])
      }
      guard let stream = SherpaOnnxCreateOnlineStream(recognizer) else {
        SherpaOnnxDestroyOnlineRecognizer(recognizer)
        throw NSError(domain: "STT", code: 4, userInfo: [NSLocalizedDescriptionKey: "Failed to create the recognition stream."])
      }

      // Publish the pair together — a reader must never see a new recognizer
      // paired with the old stream.
      self.processingQueue.sync {
        self.onlineRecognizer = recognizer
        self.onlineStream = stream
      }

      // Publish last: processAudioChunk gates on isRunning.
      self.isRunning = true
    }
  }

  // MARK: - VAD-Gated Batch Mode

  func startVADGated(
    vad vadConfig: VADConfig,
    onTranscript: @escaping (_ text: String) -> Void
  ) throws -> Promise<Void> {
    return Promise.async {
      guard let config = self.modelConfig else {
        throw NSError(domain: "STT", code: 1, userInfo: [NSLocalizedDescriptionKey: "Not initialized. Call initialize() first."])
      }
      guard !Self.streamingOnlyTypes.contains(config.type) else {
        throw NSError(domain: "STT", code: 7, userInfo: [NSLocalizedDescriptionKey: "Model type '\(config.type)' is streaming-only — use startStreaming() instead of startVADGated()."])
      }

      sttLog.info("startVADGated — vadModelPath: \(vadConfig.modelPath)")

      self.isRunning = false
      self.releaseAllHandles()

      self.onTranscriptCallback = onTranscript

      // ── VAD ──
      let vadModel = vadConfig.model ?? .silero
      let window: Int32 = vadModel == .ten ? 256 : 512

      var vc = SherpaOnnxVadModelConfig()
      switch vadModel {
      case .silero:
        vc.silero_vad.model = Self.toCString(vadConfig.modelPath)
        vc.silero_vad.threshold = Float(vadConfig.threshold ?? 0.5)
        vc.silero_vad.min_silence_duration = Float(vadConfig.minSilenceDuration ?? 0.5)
        vc.silero_vad.min_speech_duration = Float(vadConfig.minSpeechDuration ?? 0.25)
        vc.silero_vad.max_speech_duration = Float(vadConfig.maxSpeechDuration ?? 20.0)
        vc.silero_vad.window_size = window
      case .ten:
        vc.ten_vad.model = Self.toCString(vadConfig.modelPath)
        vc.ten_vad.threshold = Float(vadConfig.threshold ?? 0.5)
        vc.ten_vad.min_silence_duration = Float(vadConfig.minSilenceDuration ?? 0.5)
        vc.ten_vad.min_speech_duration = Float(vadConfig.minSpeechDuration ?? 0.25)
        vc.ten_vad.max_speech_duration = Float(vadConfig.maxSpeechDuration ?? 20.0)
        vc.ten_vad.window_size = window
      }
      vc.sample_rate = 16000
      vc.num_threads = Int32(vadConfig.numThreads ?? 1)
      vc.provider = Self.toCString((vadConfig.provider ?? .cpu).stringValue)
      vc.debug = 0

      guard let vadInstance = SherpaOnnxCreateVoiceActivityDetector(&vc, 30) else {
        throw NSError(domain: "STT", code: 5, userInfo: [NSLocalizedDescriptionKey: "Failed to create the VAD from \(vadConfig.modelPath)."])
      }
      sttLog.info("VAD created OK — window \(window)")

      // ── Offline recognizer ──
      let modelDir = config.modelDir
      let files = config.files
      func path(_ override: String?, _ fallback: String) -> String {
        return "\(modelDir)/\(override ?? fallback)"
      }

      var offlineConfig = SherpaOnnxOfflineRecognizerConfig()
      offlineConfig.feat_config.sample_rate = 16000
      offlineConfig.feat_config.feature_dim = 80
      offlineConfig.decoding_method = Self.toCString("greedy_search")
      offlineConfig.model_config.num_threads = Int32(config.numThreads ?? 2)
      offlineConfig.model_config.provider = Self.toCString((config.provider ?? .cpu).stringValue)
      offlineConfig.model_config.debug = 0
      offlineConfig.model_config.tokens = Self.toCString(path(files?.tokens, "tokens.txt"))

      let singleFile = path(files?.model, "model.onnx")

      switch config.type {
      case .whisper:
        offlineConfig.model_config.whisper.encoder = Self.toCString(path(files?.encoder, "encoder.onnx"))
        offlineConfig.model_config.whisper.decoder = Self.toCString(path(files?.decoder, "decoder.onnx"))
        if let lang = config.language {
          offlineConfig.model_config.whisper.language = Self.toCString(lang)
        }
        offlineConfig.model_config.whisper.task = Self.toCString("transcribe")
      case .transducer, .nemoTransducer:
        offlineConfig.model_config.transducer.encoder = Self.toCString(path(files?.encoder, "encoder.onnx"))
        offlineConfig.model_config.transducer.decoder = Self.toCString(path(files?.decoder, "decoder.onnx"))
        offlineConfig.model_config.transducer.joiner = Self.toCString(path(files?.joiner, "joiner.onnx"))
        if config.type == .nemoTransducer {
          offlineConfig.model_config.model_type = Self.toCString("nemo_transducer")
        }
      case .paraformer:
        offlineConfig.model_config.paraformer.model = Self.toCString(singleFile)
      case .nemoCtc:
        offlineConfig.model_config.nemo_ctc.model = Self.toCString(singleFile)
      case .senseVoice:
        offlineConfig.model_config.sense_voice.model = Self.toCString(singleFile)
        if let lang = config.language {
          offlineConfig.model_config.sense_voice.language = Self.toCString(lang)
        }
      case .zipformerCtc:
        offlineConfig.model_config.zipformer_ctc.model = Self.toCString(singleFile)
      case .wenetCtc:
        offlineConfig.model_config.wenet_ctc.model = Self.toCString(singleFile)
      case .dolphin:
        offlineConfig.model_config.dolphin.model = Self.toCString(singleFile)
      case .omnilingual:
        offlineConfig.model_config.omnilingual.model = Self.toCString(singleFile)
      case .medasr:
        offlineConfig.model_config.medasr.model = Self.toCString(singleFile)
      case .fireRedAsrCtc:
        offlineConfig.model_config.fire_red_asr_ctc.model = Self.toCString(singleFile)
      case .telespeechCtc:
        // A bare string on the parent config, not a sub-struct.
        offlineConfig.model_config.telespeech_ctc = Self.toCString(singleFile)
      case .zipformer2Ctc, .toneCtc:
        SherpaOnnxDestroyVoiceActivityDetector(vadInstance)
        throw NSError(domain: "STT", code: 7, userInfo: [NSLocalizedDescriptionKey: "Model type '\(config.type)' is streaming-only — use startStreaming() instead of startVADGated()."])
      }

      guard let offline = SherpaOnnxCreateOfflineRecognizer(&offlineConfig) else {
        SherpaOnnxDestroyVoiceActivityDetector(vadInstance)
        throw NSError(domain: "STT", code: 6, userInfo: [NSLocalizedDescriptionKey: "Failed to create the offline recognizer from the model files in \(modelDir)."])
      }
      sttLog.info("offline recognizer created OK")

      self.processingQueue.sync {
        self.vad = vadInstance
        self.offlineRecognizer = offline
        self.vadWindowSize = Int(window)
        self.vadBuffer.removeAll()
      }

      self.isRunning = true
    }
  }

  // MARK: - Audio Input

  func feedAudio(samples: ArrayBuffer, sampleRate: Double) throws {
    // An ArrayBuffer arriving from JS is non-owning: its memory is only valid
    // for the duration of this synchronous call. Copy it before hopping onto
    // the processing queue.
    let count = samples.size / MemoryLayout<Float>.size
    guard count > 0 else { return }
    let src = UnsafeRawPointer(samples.data).assumingMemoryBound(to: Float.self)
    let chunk = Array(UnsafeBufferPointer(start: src, count: count))

    processingQueue.async { [weak self] in
      guard let self = self, self.isRunning else { return }

      let targetRate: Double = 16000
      if abs(sampleRate - targetRate) < 1.0 {
        chunk.withUnsafeBufferPointer { buffer in
          self.processAudioChunk(buffer.baseAddress!, count: count)
        }
      } else {
        let ratio = targetRate / sampleRate
        let outputCount = Int(Double(count) * ratio)
        guard outputCount > 0 else { return }
        var resampled = [Float](repeating: 0, count: outputCount)
        for i in 0..<outputCount {
          let srcIndex = Double(i) / ratio
          let idx = min(Int(srcIndex), count - 1)
          resampled[i] = chunk[idx]
        }
        resampled.withUnsafeBufferPointer { buffer in
          self.processAudioChunk(buffer.baseAddress!, count: outputCount)
        }
      }
    }
  }

  func startMic() throws -> Promise<Void> {
    return Promise.async {
      sttLog.info("startMic — creating AudioCapture")
      let capture = AudioCapture()
      capture.onAudioChunk = { [weak self] samples, count in
        guard count > 0 else { return }
        // `samples` points into a transient audio buffer that is only valid
        // for the duration of this synchronous callback. Copy it into a
        // Sendable array before hopping onto the processing queue.
        let chunk = Array(UnsafeBufferPointer(start: samples, count: count))
        self?.processingQueue.async {
          chunk.withUnsafeBufferPointer { buf in
            guard let base = buf.baseAddress else { return }
            self?.processAudioChunk(base, count: chunk.count)
          }
        }
      }
      try capture.start()
      self.audioCapture = capture
      sttLog.info("AudioCapture started OK")
    }
  }

  func stopMic() throws {
    sttLog.debug("stopMic")
    audioCapture?.stop()
    audioCapture = nil
  }

  // MARK: - Stop / Destroy

  func stop() throws -> Promise<Void> {
    return Promise.async {
      sttLog.debug("stop")
      self.isRunning = false
      self.onPartialCallback = nil
      self.onFinalCallback = nil
      self.onTranscriptCallback = nil

      self.processingQueue.sync {
        self.vadBuffer.removeAll()
        if let stream = self.onlineStream {
          SherpaOnnxDestroyOnlineStream(stream)
          self.onlineStream = nil
        }
      }
    }
  }

  func destroy() throws -> Promise<Void> {
    return Promise.async {
      sttLog.debug("destroy")
      self.isRunning = false
      try? self.stopMic()
      self.releaseAllHandles()
    }
  }

  /// Releases every native handle on the processing queue, so nothing is freed
  /// while processAudioChunk is using it.
  private func releaseAllHandles() {
    processingQueue.sync {
      self.vadBuffer.removeAll()
      if let stream = self.onlineStream {
        SherpaOnnxDestroyOnlineStream(stream)
        self.onlineStream = nil
      }
      if let recognizer = self.onlineRecognizer {
        SherpaOnnxDestroyOnlineRecognizer(recognizer)
        self.onlineRecognizer = nil
      }
      if let recognizer = self.offlineRecognizer {
        SherpaOnnxDestroyOfflineRecognizer(recognizer)
        self.offlineRecognizer = nil
      }
      if let vad = self.vad {
        SherpaOnnxDestroyVoiceActivityDetector(vad)
        self.vad = nil
      }
    }
  }

  // MARK: - Internal Audio Processing

  private func processAudioChunk(_ samples: UnsafePointer<Float>, count: Int) {
    guard isRunning else { return }

    // Log once per second so we can confirm audio is flowing
    chunksSinceLastLog += 1
    let now = Date()
    if now.timeIntervalSince(lastAudioLogTime) >= 1.0 {
      sttLog.info("audio flowing — \(self.chunksSinceLastLog) chunks/s, count=\(count), vadBuf=\(self.vadBuffer.count)")
      chunksSinceLastLog = 0
      lastAudioLogTime = now
    }

    if let stream = onlineStream, let recognizer = onlineRecognizer {
      processStreamingChunk(samples, count: count, stream: stream, recognizer: recognizer)
    } else if vad != nil {
      processVADChunk(samples, count: count)
    }
  }

  private func processStreamingChunk(
    _ samples: UnsafePointer<Float>,
    count: Int,
    stream: OpaquePointer,
    recognizer: OpaquePointer
  ) {
    SherpaOnnxOnlineStreamAcceptWaveform(stream, 16000, samples, Int32(count))

    while SherpaOnnxIsOnlineStreamReady(recognizer, stream) == 1 {
      SherpaOnnxDecodeOnlineStream(recognizer, stream)
    }

    let result = SherpaOnnxGetOnlineStreamResult(recognizer, stream)
    if let result = result {
      let text = String(cString: result.pointee.text)
      if !text.isEmpty {
        DispatchQueue.main.async { [weak self] in
          self?.onPartialCallback?(text)
        }
      }
      if SherpaOnnxOnlineStreamIsEndpoint(recognizer, stream) == 1 {
        if !text.isEmpty {
          DispatchQueue.main.async { [weak self] in
            self?.onFinalCallback?(text)
          }
        }
        SherpaOnnxOnlineStreamReset(recognizer, stream)
      }
      SherpaOnnxDestroyOnlineRecognizerResult(result)
    }
  }

  private func processVADChunk(_ samples: UnsafePointer<Float>, count: Int) {
    guard let vad = vad else { return }
    let windowSize = vadWindowSize
    guard windowSize > 0 else { return }

    // sherpa makes one decision per AcceptWaveform call, so feed exactly one
    // window at a time and carry the remainder into the next chunk.
    vadBuffer.append(contentsOf: UnsafeBufferPointer(start: samples, count: count))

    while vadBuffer.count >= windowSize {
      vadBuffer.withUnsafeBufferPointer { buf in
        SherpaOnnxVoiceActivityDetectorAcceptWaveform(vad, buf.baseAddress!, Int32(windowSize))
      }
      vadBuffer.removeFirst(windowSize)

      while SherpaOnnxVoiceActivityDetectorEmpty(vad) == 0 {
        let segment = SherpaOnnxVoiceActivityDetectorFront(vad)
        if let segment = segment {
          decodeOfflineSegment(samples: segment.pointee.samples, count: Int(segment.pointee.n))
          SherpaOnnxDestroySpeechSegment(segment)
        }
        SherpaOnnxVoiceActivityDetectorPop(vad)
      }
    }
  }

  private func decodeOfflineSegment(samples: UnsafePointer<Float>?, count: Int) {
    guard let recognizer = offlineRecognizer, let samples = samples, count > 0 else { return }

    sttLog.info("decodeOfflineSegment — \(count) samples (\(String(format: "%.2f", Double(count) / 16000.0))s)")

    guard let stream = SherpaOnnxCreateOfflineStream(recognizer) else {
      sttLog.error("decodeOfflineSegment — failed to create offline stream")
      return
    }

    SherpaOnnxAcceptWaveformOffline(stream, 16000, samples, Int32(count))
    SherpaOnnxDecodeOfflineStream(recognizer, stream)

    let result = SherpaOnnxGetOfflineStreamResult(stream)
    if let result = result {
      let text = String(cString: result.pointee.text).trimmingCharacters(in: .whitespacesAndNewlines)
      sttLog.info("transcript: '\(text)'")
      if !text.isEmpty {
        DispatchQueue.main.async { [weak self] in
          self?.onTranscriptCallback?(text)
        }
      }
      SherpaOnnxDestroyOfflineRecognizerResult(result)
    }

    SherpaOnnxDestroyOfflineStream(stream)
  }

  // MARK: - Helpers

  private static func toCString(_ string: String) -> UnsafePointer<CChar>? {
    return (string as NSString).utf8String
  }
}
