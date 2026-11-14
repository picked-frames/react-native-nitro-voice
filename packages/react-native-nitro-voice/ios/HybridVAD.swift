import Foundation
import NitroModules

class HybridVAD: HybridVADSpec, @unchecked Sendable {

  // MARK: - State

  private var vad: OpaquePointer?
  private var onSpeechStartCallback: (() -> Void)?
  private var onSpeechEndCallback: ((ArrayBuffer) -> Void)?
  private var wasSpeaking = false

  private let processingQueue = DispatchQueue(label: "com.nitrovoice.vad.processing", qos: .userInteractive)

  // sherpa-onnx makes ONE speech/non-speech decision per AcceptWaveform call and
  // can emit at most one segment per call, so audio must be fed one window at a
  // time — handing it a whole chunk collapses several windows into a single
  // decision and speech-end stops firing. Anything left over after the last full
  // window is carried into the next call rather than dropped.
  private var pendingSamples: [Float] = []
  private var configuredWindowSize = 0

  // MARK: - Properties

  var windowSize: Double {
    return Double(configuredWindowSize)
  }

  // MARK: - Initialize

  func initialize(config: VADConfig) throws -> Promise<Void> {
    return Promise.async {
      let model = config.model ?? .silero
      // Silero requires exactly 512; TEN wants 160 or 256.
      let window: Int32 = model == .ten ? 256 : 512

      var vadConfig = SherpaOnnxVadModelConfig()
      switch model {
      case .silero:
        vadConfig.silero_vad.model = Self.toCString(config.modelPath)
        vadConfig.silero_vad.threshold = Float(config.threshold ?? 0.5)
        vadConfig.silero_vad.min_silence_duration = Float(config.minSilenceDuration ?? 0.5)
        vadConfig.silero_vad.min_speech_duration = Float(config.minSpeechDuration ?? 0.25)
        vadConfig.silero_vad.max_speech_duration = Float(config.maxSpeechDuration ?? 20.0)
        vadConfig.silero_vad.window_size = window
      case .ten:
        vadConfig.ten_vad.model = Self.toCString(config.modelPath)
        vadConfig.ten_vad.threshold = Float(config.threshold ?? 0.5)
        vadConfig.ten_vad.min_silence_duration = Float(config.minSilenceDuration ?? 0.5)
        vadConfig.ten_vad.min_speech_duration = Float(config.minSpeechDuration ?? 0.25)
        vadConfig.ten_vad.max_speech_duration = Float(config.maxSpeechDuration ?? 20.0)
        vadConfig.ten_vad.window_size = window
      }
      vadConfig.sample_rate = 16000
      vadConfig.num_threads = Int32(config.numThreads ?? 1)
      vadConfig.provider = Self.toCString((config.provider ?? .cpu).stringValue)
      vadConfig.debug = 0

      self.vad = SherpaOnnxCreateVoiceActivityDetector(&vadConfig, 30)
      guard self.vad != nil else {
        throw NSError(domain: "VAD", code: 1, userInfo: [NSLocalizedDescriptionKey: "Failed to create VAD. Check the model file at: \(config.modelPath) — and that it matches model type '\(model == .ten ? "ten" : "silero")'."])
      }
      self.configuredWindowSize = Int(window)
    }
  }

  // MARK: - Start

  func start(
    onSpeechStart: @escaping () -> Void,
    onSpeechEnd: @escaping (_ audio: ArrayBuffer) -> Void
  ) throws -> () -> Void {
    self.onSpeechStartCallback = onSpeechStart
    self.onSpeechEndCallback = onSpeechEnd
    self.wasSpeaking = false

    return { [weak self] in
      self?.onSpeechStartCallback = nil
      self?.onSpeechEndCallback = nil
    }
  }

  // MARK: - Process Chunk

  func processChunk(samples: ArrayBuffer) throws {
    // An ArrayBuffer arriving from JS is non-owning: its memory is only valid
    // for the duration of this synchronous call. Copy it before hopping onto
    // the processing queue.
    let count = samples.size / MemoryLayout<Float>.size
    guard count > 0 else { return }
    let src = UnsafeRawPointer(samples.data).assumingMemoryBound(to: Float.self)
    let chunk = Array(UnsafeBufferPointer(start: src, count: count))

    processingQueue.async { [weak self] in
      guard let self = self, let vad = self.vad else { return }
      let windowSize = self.configuredWindowSize
      guard windowSize > 0 else { return }

      self.pendingSamples.append(contentsOf: chunk)

      while self.pendingSamples.count >= windowSize {
        self.pendingSamples.withUnsafeBufferPointer { buf in
          SherpaOnnxVoiceActivityDetectorAcceptWaveform(vad, buf.baseAddress!, Int32(windowSize))
        }
        self.pendingSamples.removeFirst(windowSize)

        // Detect speech start
        let isSpeaking = SherpaOnnxVoiceActivityDetectorDetected(vad) == 1
        if isSpeaking && !self.wasSpeaking {
          self.wasSpeaking = true
          DispatchQueue.main.async { [weak self] in
            self?.onSpeechStartCallback?()
          }
        }

        // Check for completed speech segments
        while SherpaOnnxVoiceActivityDetectorEmpty(vad) == 0 {
          let segment = SherpaOnnxVoiceActivityDetectorFront(vad)
          if let segment = segment {
            let segmentCount = Int(segment.pointee.n)
            if segmentCount > 0, let segmentSamples = segment.pointee.samples {
              let bufferSize = segmentCount * MemoryLayout<Float>.size
              let buffer = ArrayBuffer.allocate(size: bufferSize)
              memcpy(buffer.data, segmentSamples, bufferSize)
              DispatchQueue.main.async { [weak self] in
                self?.onSpeechEndCallback?(buffer)
              }
            }
            SherpaOnnxDestroySpeechSegment(segment)
          }
          SherpaOnnxVoiceActivityDetectorPop(vad)
          self.wasSpeaking = false
        }
      }
    }
  }

  // MARK: - Reset / Destroy

  func reset() throws {
    // pendingSamples and the native VAD are only ever touched on processingQueue —
    // mutating them from the caller's thread would race an in-flight processChunk.
    processingQueue.sync {
      if let vad = self.vad {
        SherpaOnnxVoiceActivityDetectorReset(vad)
      }
      self.pendingSamples.removeAll()
      self.wasSpeaking = false
    }
  }

  func destroy() throws {
    onSpeechStartCallback = nil
    onSpeechEndCallback = nil
    processingQueue.sync {
      self.pendingSamples.removeAll()
      if let vad = self.vad {
        SherpaOnnxDestroyVoiceActivityDetector(vad)
        self.vad = nil
      }
    }
  }

  // MARK: - Helpers

  private static func toCString(_ string: String) -> UnsafePointer<CChar>? {
    return (string as NSString).utf8String
  }
}
