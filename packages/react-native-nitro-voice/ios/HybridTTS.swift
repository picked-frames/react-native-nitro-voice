import Foundation
import NitroModules
import OSLog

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

  /// Set only when the library plays the audio. Guarded by `genLock`.
  private var _player: SpeechPlayer?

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

  private func currentPlayer() -> SpeechPlayer? {
    genLock.lock(); defer { genLock.unlock() }
    return _player
  }

  /// Swaps the player and closes the old one.
  private func replacePlayer(with player: SpeechPlayer?) {
    genLock.lock()
    let old = _player
    _player = player
    genLock.unlock()
    old?.close()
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
      self.replacePlayer(with: nil)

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
      func list(_ names: String) -> String {
        return names
          .split(separator: ",")
          .map { $0.trimmingCharacters(in: .whitespaces) }
          .filter { !$0.isEmpty }
          .map(resolve)
          .joined(separator: ",")
      }
      func ifPresent(_ name: String) -> String {
        let path = resolve(name)
        return fm.fileExists(atPath: path) ? path : ""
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
      let lexicon = files?.lexicon.map(list) ?? ifPresent("lexicon.txt")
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

      let ruleFsts = files?.ruleFsts.map(list) ?? ifPresent("rule.fst")
      if !ruleFsts.isEmpty {
        ttsConfig.rule_fsts = Self.toCString(ruleFsts)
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
        let player = try SpeechPlayer(sampleRate: sr)
        self.replacePlayer(with: player)
        // Not fatal: speak() tries again, and rejects if it still fails.
        do {
          try player.prepare()
        } catch {
          ttsLog.error("Couldn't start playback: \(error)")
        }
      } else {
        ttsLog.info("playback disabled — audio is delivered via onAudioChunk only")
      }
    }
  }

  // MARK: - Speak

  func speak(
    passages: [String],
    onAudioChunk: @escaping (_ samples: ArrayBuffer, _ sampleRate: Double) -> Void,
    onGenerated: @escaping () -> Void,
    onDone: @escaping () -> Void
  ) throws -> Promise<Void> {
    return Promise.async {
      guard let tts = self.beginUsingEngine() else {
        throw RuntimeError.error(withMessage: "Not initialized. Call initialize() first.")
      }

      let myGeneration = self.bumpGeneration()

      let isCurrent = { [weak self] in self?.currentGeneration() == myGeneration }
      let player = self.currentPlayer()

      do {
        try player?.begin(myGeneration) {
          if isCurrent() { onDone() }
        }
      } catch {
        self.endUsingEngine()
        throw error
      }

      var genConfig = SherpaOnnxGenerationConfig()
      genConfig.sid = Int32(self.modelConfig?.speakerId ?? 0)
      genConfig.speed = Float(self.modelConfig?.speed ?? 1.0)

      let callbackContext = TTSCallbackContext(
        onChunk: onAudioChunk,
        sampleRate: Double(SherpaOnnxOfflineTtsSampleRate(tts)),
        isCurrent: isCurrent,
        play: { samples, count in player?.enqueue(samples, count: count, for: myGeneration) }
      )

      let contextPtr = Unmanaged.passRetained(callbackContext).toOpaque()

      for passage in passages {
        guard isCurrent() else { break }
        let deliveredBefore = callbackContext.delivered

        let generated = SherpaOnnxOfflineTtsGenerateWithConfig(
          tts,
          passage,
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

        // It returns NULL when nothing was generated.
        guard let audio = generated else { continue }

        // Not every model family is sure to call the callback (Kitten didn't
        // before sherpa-onnx 2.0.4), but the finished audio is always returned.
        if isCurrent(), callbackContext.delivered == deliveredBefore,
           audio.pointee.n > 0, let samples = audio.pointee.samples {
          callbackContext.deliver(samples, count: Int(audio.pointee.n))
        }

        // The C API allocates and returns all of the audio even when a progress
        // callback is supplied — not freeing it leaks every generated sample.
        SherpaOnnxDestroyOfflineTtsGeneratedAudio(audio)
      }

      Unmanaged<TTSCallbackContext>.fromOpaque(contextPtr).release()
      self.endUsingEngine()

      // Suppress callbacks for an utterance that stop()/destroy() superseded.
      guard self.currentGeneration() == myGeneration else { return }

      // sherpa-onnx returns empty audio rather than an error when its frontend
      // can't turn the text into tokens; without this check speak() would
      // "succeed" in silence.
      guard callbackContext.delivered > 0 else {
        throw RuntimeError.error(withMessage: Self.noAudioMessage)
      }

      DispatchQueue.main.async { onGenerated() }

      if let player = player {
        // onDone waits until the rest has been heard.
        player.complete(myGeneration)
      } else {
        DispatchQueue.main.async {
          if isCurrent() { onDone() }
        }
      }
    }
  }

  // MARK: - Stop / Destroy

  func stop() throws -> Promise<Void> {
    return Promise.async {
      // Bumping the token aborts the in-flight generation at its next chunk and
      // suppresses its onGenerated/onDone.
      let stopped = self.bumpGeneration()
      self.currentPlayer()?.cancel(upTo: stopped)
    }
  }

  func destroy() throws -> Promise<Void> {
    return Promise.async {
      self.bumpGeneration()
      self.replacePlayer(with: nil)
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
  let play: (UnsafePointer<Float>, Int) -> Void
  /// Samples handed out so far. Only touched on the generating thread.
  private(set) var delivered = 0

  /// Hands one chunk to the player and to JS. `samples` belongs to sherpa and is
  /// only valid during the call, so both destinations get copies.
  func deliver(_ samples: UnsafePointer<Float>, count: Int) {
    delivered += count
    let byteCount = count * MemoryLayout<Float>.size

    play(samples, count)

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
    play: @escaping (UnsafePointer<Float>, Int) -> Void
  ) {
    self.onChunk = onChunk
    self.sampleRate = sampleRate
    self.isCurrent = isCurrent
    self.play = play
  }
}
