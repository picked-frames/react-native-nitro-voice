import Foundation
import NitroModules
import OSLog
import AVFoundation

private let ttsLog = Logger(subsystem: "com.nitrovoice", category: "TTS")

class HybridTTS: HybridTTSSpec, @unchecked Sendable {

  // MARK: - State

  private var tts: OpaquePointer?

  // sherpa dereferences the engine pointer without validating it, so freeing it
  // under an in-flight generate is a use-after-free. Counting the calls using it
  // lets a free wait for all of them. There is no timeout: cancelling only takes
  // effect between sentences, and one sentence of a large voice can take several
  // seconds on a phone.
  private let engineUse = NSCondition()
  private var engineUsers = 0

  private var modelConfig: TTSConfig?
  private var playbackEnabled = true

  // Monotonic token identifying the current utterance. With only a bool, a stop()
  // followed by a new speak() would un-cancel the older generation and leave two
  // interleaving into the same player and callbacks.
  private let genLock = NSLock()
  private var _generation: Int64 = 0

  // Playback drain tracking, so onDone can fire when the audio has actually
  // been heard rather than when the last sample was produced.
  private let drainLock = NSLock()
  private var pendingBuffers = 0
  private var generationFinished = false
  private var doneFired = false

  // Guards the player and its engine while they are started, stopped or replaced.
  private let playerLock = NSLock()
  private var audioEngine: AVAudioEngine?
  private var playerNode: AVAudioPlayerNode?
  private var audioFormat: AVAudioFormat?

  // MARK: - Properties

  var sampleRate: Double {
    guard let tts = tts else { return 0 }
    return Double(SherpaOnnxOfflineTtsSampleRate(tts))
  }

  var numSpeakers: Double {
    guard let tts = tts else { return 0 }
    return Double(SherpaOnnxOfflineTtsNumSpeakers(tts))
  }

  // MARK: - Generation token

  @discardableResult
  private func bumpGeneration() -> Int64 {
    genLock.lock(); defer { genLock.unlock() }
    _generation += 1
    return _generation
  }

  private func currentGeneration() -> Int64 {
    genLock.lock(); defer { genLock.unlock() }
    return _generation
  }

  // MARK: - Engine lifetime

  /// The engine, kept alive until the matching `endUsingEngine()`.
  private func beginUsingEngine() -> OpaquePointer? {
    engineUse.lock(); defer { engineUse.unlock() }
    guard let tts = tts else { return nil }
    engineUsers += 1
    return tts
  }

  private func endUsingEngine() {
    engineUse.lock(); defer { engineUse.unlock() }
    engineUsers -= 1
    engineUse.broadcast()
  }

  /// Frees the engine once nothing is generating with it.
  private func releaseEngine() {
    engineUse.lock(); defer { engineUse.unlock() }
    // Cleared first, so no new call can start using it while this waits.
    guard let engine = tts else { return }
    tts = nil
    while engineUsers > 0 { engineUse.wait() }
    SherpaOnnxDestroyOfflineTts(engine)
  }

  // MARK: - Initialize

  func initialize(config: TTSConfig) throws -> Promise<Void> {
    return Promise.async {
      // Re-initializing would otherwise leak the previous engine and leave a
      // second AVAudioEngine running on the session.
      self.bumpGeneration()
      self.releaseEngine()
      self.teardownAudioEngine()

      self.modelConfig = config
      self.playbackEnabled = config.playback ?? true

      let modelDir = config.modelDir
      let files = config.files
      let fm = FileManager.default
      // Absolute paths pass through so shared files (a lexicon, a vocoder) can
      // live outside the model directory.
      func resolve(_ name: String) -> String {
        return name.hasPrefix("/") ? name : "\(modelDir)/\(name)"
      }
      func path(_ override: String?, _ fallback: String) -> String {
        return resolve(override ?? fallback)
      }

      var ttsConfig = SherpaOnnxOfflineTtsConfig()
      ttsConfig.model.num_threads = Int32(config.numThreads ?? 2)
      ttsConfig.model.provider = Self.toCString((config.provider ?? .cpu).stringValue)
      ttsConfig.model.debug = 0
      ttsConfig.max_num_sentences = 1

      ttsLog.info("TTS initialize — modelDir: \(modelDir)")

      let tokens = path(files?.tokens, "tokens.txt")
      let lengthScale = 1.0 / Float(config.speed ?? 1.0)

      // sherpa-onnx 2.x has no built-in phonemizer, so the lexicon is the text
      // frontend for every model family. An explicit one is passed through even
      // if missing, so sherpa's config validation rejects it at init instead of
      // every speak() producing silence.
      let lexicon: String = {
        if let explicit = files?.lexicon {
          return explicit
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
            .map(resolve)
            .joined(separator: ",")
        }
        let fallback = "\(modelDir)/lexicon.txt"
        return fm.fileExists(atPath: fallback) ? fallback : ""
      }()
      ttsLog.info("lexicon: \(lexicon.isEmpty ? "none" : lexicon)")

      switch config.type {
      case .vits:
        ttsConfig.model.vits.model = Self.toCString(path(files?.model, "model.onnx"))
        ttsConfig.model.vits.tokens = Self.toCString(tokens)
        ttsConfig.model.vits.lexicon = Self.toCString(lexicon)
        ttsConfig.model.vits.length_scale = lengthScale

      case .kokoro:
        ttsConfig.model.kokoro.model = Self.toCString(path(files?.model, "model.onnx"))
        ttsConfig.model.kokoro.voices = Self.toCString(path(files?.voices, "voices.bin"))
        ttsConfig.model.kokoro.tokens = Self.toCString(tokens)
        ttsConfig.model.kokoro.lexicon = Self.toCString(lexicon)
        ttsConfig.model.kokoro.length_scale = lengthScale

      case .kitten:
        ttsConfig.model.kitten.model = Self.toCString(path(files?.model, "model.onnx"))
        ttsConfig.model.kitten.voices = Self.toCString(path(files?.voices, "voices.bin"))
        ttsConfig.model.kitten.tokens = Self.toCString(tokens)
        ttsConfig.model.kitten.lexicon = Self.toCString(lexicon)
        ttsConfig.model.kitten.length_scale = lengthScale

      case .matcha:
        ttsConfig.model.matcha.acoustic_model = Self.toCString(path(files?.acousticModel, "acoustic_model.onnx"))
        ttsConfig.model.matcha.vocoder = Self.toCString(path(files?.vocoder, "vocoder.onnx"))
        ttsConfig.model.matcha.tokens = Self.toCString(tokens)
        ttsConfig.model.matcha.lexicon = Self.toCString(lexicon)
        ttsConfig.model.matcha.length_scale = lengthScale
      }

      let ruleFstsPath = "\(modelDir)/rule.fst"
      if fm.fileExists(atPath: ruleFstsPath) {
        ttsConfig.rule_fsts = Self.toCString(ruleFstsPath)
      }

      self.tts = SherpaOnnxCreateOfflineTts(&ttsConfig)
      guard self.tts != nil else {
        throw RuntimeError.error(withMessage: "Failed to create the TTS engine from the model files in \(modelDir).")
      }

      let sr = Double(SherpaOnnxOfflineTtsSampleRate(self.tts!))
      ttsLog.info("TTS engine created OK — sampleRate=\(sr)")
      // When playback is disabled we deliberately skip AVAudioEngine setup —
      // that also avoids taking over the app's AVAudioSession category.
      if self.playbackEnabled {
        self.setupAudioEngine(sampleRate: sr)
      } else {
        ttsLog.info("playback disabled — audio is delivered via onAudioChunk only")
      }
    }
  }

  private func setupAudioEngine(sampleRate: Double) {
    let engine = AVAudioEngine()
    let player = AVAudioPlayerNode()
    guard let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: sampleRate, channels: 1, interleaved: false) else {
      ttsLog.error("Failed to create AVAudioFormat for sampleRate=\(sampleRate)")
      return
    }

    engine.attach(player)
    engine.connect(player, to: engine.mainMixerNode, format: format)

    playerLock.lock()
    audioEngine = engine
    playerNode = player
    audioFormat = format
    playerLock.unlock()
    AudioSession.addPlayer()

    // Not fatal: speak() tries again, and reports it if it still fails.
    do {
      try startPlayer()
      ttsLog.info("AVAudioEngine started — sampleRate=\(sampleRate)")
    } catch {
      ttsLog.error("AVAudioEngine start failed: \(error)")
    }
  }

  /// Gets the player running, if this voice plays its own audio. The system
  /// stops the engine whenever the audio route or session changes, such as when
  /// the mic opens or a call comes in. Audio scheduled on a stopped engine is
  /// never played, and onDone would never fire.
  private func startPlayer() throws {
    playerLock.lock(); defer { playerLock.unlock() }
    guard let engine = audioEngine, let player = playerNode else { return }

    try AudioSession.preparePlayback(beforeChange: {
      player.stop()
      engine.stop()
    })
    if !engine.isRunning {
      player.stop()
      try engine.start()
    }
    if !player.isPlaying { player.play() }
  }

  private func teardownAudioEngine() {
    playerLock.lock()
    let hadEngine = audioEngine != nil
    playerNode?.stop()
    audioEngine?.stop()
    audioEngine = nil
    playerNode = nil
    audioFormat = nil
    playerLock.unlock()
    if hadEngine { AudioSession.removePlayer() }
  }

  // MARK: - Speak

  func speak(
    text: String,
    onAudioChunk: @escaping (_ samples: ArrayBuffer, _ sampleRate: Double) -> Void,
    onGenerated: @escaping () -> Void,
    onDone: @escaping () -> Void
  ) throws -> Promise<Void> {
    return Promise.async {
      guard let tts = self.beginUsingEngine() else {
        throw RuntimeError.error(withMessage: "Not initialized. Call initialize() first.")
      }

      let myGeneration = self.bumpGeneration()

      do {
        try self.startPlayer()
      } catch {
        self.endUsingEngine()
        throw error
      }

      self.drainLock.lock()
      self.pendingBuffers = 0
      self.generationFinished = false
      self.doneFired = false
      self.drainLock.unlock()

      var genConfig = SherpaOnnxGenerationConfig()
      genConfig.sid = Int32(self.modelConfig?.speakerId ?? 0)
      genConfig.speed = Float(self.modelConfig?.speed ?? 1.0)

      let callbackContext = TTSCallbackContext(
        onChunk: onAudioChunk,
        sampleRate: Double(SherpaOnnxOfflineTtsSampleRate(tts)),
        isCurrent: { [weak self] in self?.currentGeneration() == myGeneration },
        schedule: { [weak self] pcm in
          self?.schedule(pcm, generation: myGeneration, onDone: onDone)
        },
        playerNode: self.playerNode,
        audioFormat: self.audioFormat
      )

      let contextPtr = Unmanaged.passRetained(callbackContext).toOpaque()

      let generated = SherpaOnnxOfflineTtsGenerateWithConfig(
        tts,
        text,
        &genConfig,
        { samplesPtr, count, _, arg in
          guard let arg = arg else { return 0 }
          let ctx = Unmanaged<TTSCallbackContext>.fromOpaque(arg).takeUnretainedValue()

          guard ctx.isCurrent() else { return 0 }

          if let samplesPtr = samplesPtr, count > 0 {
            ctx.deliver(samplesPtr, count: Int(count))
          }
          return 1
        },
        contextPtr
      )

      let ctx = Unmanaged<TTSCallbackContext>.fromOpaque(contextPtr).takeRetainedValue()

      // The C API allocates and returns the whole utterance even when a progress
      // callback is supplied — not freeing it leaks every generated sample.
      // It returns NULL when nothing was generated.
      defer {
        if let generated = generated {
          SherpaOnnxDestroyOfflineTtsGeneratedAudio(generated)
        }
      }

      self.endUsingEngine()

      // Suppress callbacks for an utterance that stop()/destroy() superseded.
      guard self.currentGeneration() == myGeneration else { return }

      // Not every model family streams: as of sherpa-onnx 2.0.1, Kitten never
      // calls the callback and only returns the finished utterance.
      if ctx.delivered == 0, let audio = generated, audio.pointee.n > 0,
         let samples = audio.pointee.samples {
        ctx.deliver(samples, count: Int(audio.pointee.n))
      }

      // sherpa-onnx returns empty audio rather than an error when its frontend
      // can't turn the text into tokens; without this check speak() would
      // "succeed" in silence.
      guard ctx.delivered > 0 else {
        throw RuntimeError.error(withMessage: Self.noAudioMessage)
      }

      DispatchQueue.main.async { onGenerated() }

      // Generation is done; onDone waits for the scheduled audio to drain.
      self.drainLock.lock()
      self.generationFinished = true
      let nothingPending = self.pendingBuffers == 0
      self.drainLock.unlock()

      if nothingPending {
        self.fireDoneIfReady(generation: myGeneration, onDone: onDone)
      }
    }
  }

  /// Schedules one generated chunk and counts it, so onDone can wait for the
  /// audio to actually be heard rather than merely produced.
  private func schedule(_ pcm: AVAudioPCMBuffer, generation: Int64, onDone: @escaping () -> Void) {
    guard let player = playerNode else { return }

    drainLock.lock()
    pendingBuffers += 1
    drainLock.unlock()

    player.scheduleBuffer(pcm, at: nil, options: [], completionCallbackType: .dataPlayedBack) { [weak self] _ in
      // Stopping the player also completes its buffers. The count belongs to the
      // current utterance, so one from an earlier utterance mustn't change it.
      guard let self = self, self.currentGeneration() == generation else { return }
      self.drainLock.lock()
      self.pendingBuffers -= 1
      let drained = self.pendingBuffers == 0 && self.generationFinished
      self.drainLock.unlock()
      if drained {
        self.fireDoneIfReady(generation: generation, onDone: onDone)
      }
    }
  }

  private func fireDoneIfReady(generation: Int64, onDone: @escaping () -> Void) {
    drainLock.lock()
    let shouldFire = !doneFired
    if shouldFire { doneFired = true }
    drainLock.unlock()

    guard shouldFire, currentGeneration() == generation else { return }
    DispatchQueue.main.async { onDone() }
  }

  // MARK: - Stop / Destroy

  func stop() throws -> Promise<Void> {
    return Promise.async {
      // Bumping the token aborts the in-flight generation at its next chunk and
      // suppresses its onGenerated/onDone.
      self.bumpGeneration()
      self.drainLock.lock()
      self.pendingBuffers = 0
      self.generationFinished = false
      self.doneFired = true
      self.drainLock.unlock()
      // The next speak() starts it again.
      self.playerLock.lock()
      self.playerNode?.stop()
      self.playerLock.unlock()
    }
  }

  func destroy() throws -> Promise<Void> {
    return Promise.async {
      self.bumpGeneration()
      self.teardownAudioEngine()

      self.releaseEngine()
    }
  }

  // MARK: - Helpers

  private static let noAudioMessage =
    "The model produced no audio for this text. sherpa-onnx 2.x turns text into " +
    "phonemes with a lexicon: set files.lexicon (or put lexicon.txt in the model " +
    "directory). Words missing from the lexicon are skipped, so text made only of " +
    "unknown words is silent too."

  private static func toCString(_ string: String) -> UnsafePointer<CChar>? {
    return (string as NSString).utf8String
  }
}

// MARK: - TTS Callback Context

private class TTSCallbackContext {
  let onChunk: (ArrayBuffer, Double) -> Void
  let sampleRate: Double
  let isCurrent: () -> Bool
  let schedule: (AVAudioPCMBuffer) -> Void
  let playerNode: AVAudioPlayerNode?
  let audioFormat: AVAudioFormat?
  /// Samples handed out so far. Only touched on the generating thread.
  private(set) var delivered = 0

  /// Hands one chunk to the player and to JS. `samples` belongs to sherpa and is
  /// only valid during the call, so both destinations get copies.
  func deliver(_ samples: UnsafePointer<Float>, count: Int) {
    delivered += count
    let byteCount = count * MemoryLayout<Float>.size

    if let format = audioFormat,
       let pcmBuffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)),
       let channelData = pcmBuffer.floatChannelData {
      pcmBuffer.frameLength = AVAudioFrameCount(count)
      memcpy(channelData[0], samples, byteCount)
      schedule(pcmBuffer)
    }

    let buffer = ArrayBuffer.allocate(size: byteCount)
    memcpy(buffer.data, samples, byteCount)
    let onChunk = self.onChunk
    let sampleRate = self.sampleRate
    DispatchQueue.main.async {
      onChunk(buffer, sampleRate)
    }
  }

  init(
    onChunk: @escaping (ArrayBuffer, Double) -> Void,
    sampleRate: Double,
    isCurrent: @escaping () -> Bool,
    schedule: @escaping (AVAudioPCMBuffer) -> Void,
    playerNode: AVAudioPlayerNode?,
    audioFormat: AVAudioFormat?
  ) {
    self.onChunk = onChunk
    self.sampleRate = sampleRate
    self.isCurrent = isCurrent
    self.schedule = schedule
    self.playerNode = playerNode
    self.audioFormat = audioFormat
  }
}
