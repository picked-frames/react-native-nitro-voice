import AVFoundation
import NitroModules
import OSLog
import UIKit

private let captureLog = Logger(subsystem: "com.nitrovoice", category: "AudioCapture")

/// Delivers mono Float32 audio from the microphone until it is stopped.
///
/// The system stops an AVAudioEngine when a call comes in or the audio route
/// changes, and it stays stopped, so this builds a new one when it can. A new one
/// because the new route's mic may have another sample rate.
///
/// All state is confined to `queue`.
final class AudioCapture: @unchecked Sendable {

  /// The samples are only valid during the call. Set it before `start`.
  var onAudioChunk: ((_ samples: UnsafePointer<Float>, _ count: Int) -> Void)?

  private static let maxAttempts = 4
  private static let retryDelay = 0.5
  /// Long enough for every endpoint rule, which is all the silence is for.
  private static let maxSilence = 3.0

  private let queue = DispatchQueue(label: "com.nitrovoice.audio-capture")
  private let targetSampleRate: Double
  private var engine: AVAudioEngine?
  private var engineObserver: NSObjectProtocol?
  private var observers: [NSObjectProtocol] = []

  private var isCapturing = false
  /// Another app, such as a phone call, has the mic.
  private var isInterrupted = false
  private var isRecovering = false
  /// When the audio stopped, as system uptime. Nil while it is flowing.
  private var stoppedAt: TimeInterval?

  init(targetSampleRate: Double = 16000) {
    self.targetSampleRate = targetSampleRate
  }

  deinit {
    // Nothing else can hold a reference now, so `queue` isn't needed.
    shutDown()
  }

  func start() throws {
    try queue.sync {
      guard !isCapturing else { return }
      try AudioSession.beginCapture()
      isCapturing = true
      do {
        try startEngine()
      } catch {
        shutDown()
        throw error
      }
      observe()
    }
  }

  func stop() {
    queue.sync { shutDown() }
  }

  // MARK: - System events

  private func observe() {
    let queue = self.queue
    observers = [
      AudioSession.observeInterruptions { [weak self] interruption in
        queue.async {
          switch interruption {
          case .began: self?.interruptionBegan()
          case .ended(let shouldResume): self?.interruptionEnded(shouldResume: shouldResume)
          }
        }
      },
      NotificationCenter.default.addObserver(
        forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil
      ) { [weak self] _ in
        queue.async { self?.appBecameActive() }
      },
    ]
  }

  private func engineChanged(_ changed: AVAudioEngine) {
    guard changed === engine, !changed.isRunning else { return }
    recover()
  }

  private func interruptionBegan() {
    guard isCapturing else { return }
    isInterrupted = true
    markStopped()
  }

  private func interruptionEnded(shouldResume: Bool) {
    guard isInterrupted else { return }
    if shouldResume {
      isInterrupted = false
      recover()
      return
    }
    // Another app is still playing, so take the audio back only if the user is
    // in this one. Otherwise `appBecameActive` does it when they return.
    DispatchQueue.main.async { [weak self] in
      guard UIApplication.shared.applicationState == .active else { return }
      self?.resumeIfInterrupted()
    }
  }

  private func resumeIfInterrupted() {
    queue.async {
      guard self.isInterrupted else { return }
      self.isInterrupted = false
      self.recover()
    }
  }

  /// iOS doesn't promise to announce the end of an interruption, and stops the
  /// engine of a suspended app, so check here too.
  private func appBecameActive() {
    guard isCapturing else { return }
    if isInterrupted {
      // Fails, and goes on waiting, if the other app still has the mic.
      try? resume()
    } else if engine?.isRunning != true {
      recover()
    }
  }

  // MARK: - On `queue`

  private func markStopped() {
    if stoppedAt == nil { stoppedAt = ProcessInfo.processInfo.systemUptime }
  }

  /// Gets the mic going again after the engine stopped. During an interruption
  /// that waits until it ends.
  private func recover() {
    guard isCapturing, !isRecovering, !isInterrupted else { return }
    isRecovering = true
    markStopped()
    attemptRecovery(1)
  }

  private func attemptRecovery(_ attempt: Int) {
    // Something else may have resumed it while this waited to retry.
    guard isRecovering else { return }
    guard isCapturing, !isInterrupted else {
      isRecovering = false
      return
    }
    do {
      try resume()
    } catch {
      // The session can take a moment to settle, and a call can stop the engine
      // before its interruption is announced.
      guard attempt < Self.maxAttempts else {
        // Still capturing as far as the caller knows: the next interruption to
        // end, or the app becoming active, tries again.
        isRecovering = false
        isInterrupted = true
        captureLog.error("Couldn't resume the microphone yet: \(error)")
        return
      }
      queue.asyncAfter(deadline: .now() + Self.retryDelay) { [weak self] in
        self?.attemptRecovery(attempt + 1)
      }
    }
  }

  private func resume() throws {
    stopEngine()
    try AudioSession.resumeCapture()
    try startEngine()
    isInterrupted = false
    isRecovering = false
    captureLog.info("Resumed the microphone after it stopped")
  }

  private func startEngine() throws {
    let engine = AVAudioEngine()
    let inputNode = engine.inputNode
    let inputFormat = inputNode.outputFormat(forBus: 0)

    // Without a usable mic the format is empty, and installTap raises an
    // exception Swift can't catch.
    guard inputFormat.sampleRate > 0, inputFormat.channelCount > 0 else {
      throw RuntimeError.error(withMessage: "The microphone isn't available.")
    }
    guard let targetFormat = AVAudioFormat(
      commonFormat: .pcmFormatFloat32,
      sampleRate: targetSampleRate,
      channels: 1,
      interleaved: false
    ) else {
      throw RuntimeError.error(withMessage: "Failed to create target audio format")
    }
    guard let converter = AVAudioConverter(from: inputFormat, to: targetFormat) else {
      throw RuntimeError.error(withMessage: "Failed to create audio converter from \(inputFormat.sampleRate)Hz to \(targetSampleRate)Hz")
    }

    let targetSampleRate = self.targetSampleRate
    let onAudioChunk = self.onAudioChunk
    let passThrough = abs(inputFormat.sampleRate - targetSampleRate) < 1.0 && inputFormat.channelCount == 1
    // Only the tap reads this, and it runs on one thread.
    var silentSince = stoppedAt

    inputNode.installTap(onBus: 0, bufferSize: 1024, format: inputFormat) { buffer, _ in
      // Stand in for the audio that was missed. Without it, words from before and
      // after a call would be heard as one sentence.
      if let since = silentSince {
        silentSince = nil
        Self.deliverSilence(
          seconds: ProcessInfo.processInfo.systemUptime - since,
          sampleRate: targetSampleRate,
          to: onAudioChunk
        )
      }

      if passThrough {
        if let channelData = buffer.floatChannelData {
          onAudioChunk?(channelData[0], Int(buffer.frameLength))
        }
        return
      }

      let frameCapacity = AVAudioFrameCount(
        Double(buffer.frameLength) * targetSampleRate / inputFormat.sampleRate
      )
      guard let converted = AVAudioPCMBuffer(pcmFormat: targetFormat, frameCapacity: frameCapacity) else {
        return
      }
      var error: NSError?
      let status = converter.convert(to: converted, error: &error) { _, outStatus in
        outStatus.pointee = .haveData
        return buffer
      }
      if status == .haveData, let channelData = converted.floatChannelData {
        onAudioChunk?(channelData[0], Int(converted.frameLength))
      }
    }

    engine.prepare()
    do {
      try engine.start()
    } catch {
      inputNode.removeTap(onBus: 0)
      throw error
    }

    self.engine = engine
    stoppedAt = nil
    let queue = self.queue
    engineObserver = NotificationCenter.default.addObserver(
      forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil
    ) { [weak self, weak engine] _ in
      queue.async {
        if let engine = engine { self?.engineChanged(engine) }
      }
    }
  }

  private static func deliverSilence(
    seconds: Double,
    sampleRate: Double,
    to onAudioChunk: ((UnsafePointer<Float>, Int) -> Void)?
  ) {
    var remaining = Int(min(max(seconds, 0), maxSilence) * sampleRate)
    let silence = [Float](repeating: 0, count: max(1, Int(sampleRate / 10)))
    while remaining > 0 {
      let count = min(remaining, silence.count)
      silence.withUnsafeBufferPointer { onAudioChunk?($0.baseAddress!, count) }
      remaining -= count
    }
  }

  private func stopEngine() {
    if let observer = engineObserver {
      NotificationCenter.default.removeObserver(observer)
      engineObserver = nil
    }
    engine?.inputNode.removeTap(onBus: 0)
    engine?.stop()
    engine = nil
  }

  private func shutDown() {
    guard isCapturing else { return }
    isCapturing = false
    isInterrupted = false
    isRecovering = false
    stoppedAt = nil
    observers.forEach(NotificationCenter.default.removeObserver)
    observers = []
    stopEngine()
    AudioSession.endCapture()
  }
}
