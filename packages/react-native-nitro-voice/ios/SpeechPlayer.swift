import AVFoundation
import NitroModules
import OSLog
import UIKit

private let playerLog = Logger(subsystem: "com.nitrovoice", category: "SpeechPlayer")

/// Plays one utterance at a time and reports when it has actually been heard.
///
/// The system stops an AVAudioEngine whenever the audio route or session
/// changes, such as when the mic opens or a call comes in, and whatever was
/// scheduled on it is lost. So this keeps every buffer until it has played, and
/// schedules the rest again once the engine is back.
///
/// All state is confined to `queue`. AVAudioPlayerNode deadlocks if it is stopped
/// from, or while blocking, one of its own callbacks, so those only hop onto it.
final class SpeechPlayer: @unchecked Sendable {

  private struct Buffer {
    let id: Int
    let pcm: AVAudioPCMBuffer
  }

  private struct Utterance {
    let id: Int64
    let onDone: () -> Void
    /// Not heard yet, in order.
    var pending: [Buffer] = []
    /// Nothing more will be enqueued.
    var isComplete = false
    /// Playback couldn't be resumed, so the rest is skipped.
    var isAbandoned = false
  }

  /// Recovery resumes at the start of a buffer, so this is the most it repeats.
  private static let bufferSeconds = 0.2
  private static let maxAttempts = 4
  private static let retryDelay = 0.5

  private let queue = DispatchQueue(label: "com.nitrovoice.speech-player")
  private let engine = AVAudioEngine()
  private let node = AVAudioPlayerNode()
  private let format: AVAudioFormat
  private var observers: [NSObjectProtocol] = []

  private var utterance: Utterance?
  /// Highest id begun or cancelled. Calls can arrive out of order, and an older
  /// one mustn't undo a newer one.
  private var latestId: Int64 = 0
  private var nextBufferId = 0
  /// Goes up whenever scheduled buffers are dropped. Dropping them also runs
  /// their callbacks, and those must not count as having been heard.
  private var epoch = 0
  /// Another app, such as a phone call, has the audio.
  private var isInterrupted = false
  private var isRecovering = false
  private var isClosed = false

  init(sampleRate: Double) throws {
    guard let format = AVAudioFormat(
      commonFormat: .pcmFormatFloat32, sampleRate: sampleRate, channels: 1, interleaved: false
    ) else {
      throw RuntimeError.error(withMessage: "Can't play audio at \(sampleRate) Hz.")
    }
    self.format = format
    engine.attach(node)
    engine.connect(node, to: engine.mainMixerNode, format: format)
    AudioSession.addPlayer()
    observe()
  }

  deinit {
    // Nothing else can hold a reference now, so `queue` isn't needed.
    shutDown()
  }

  // MARK: - System events

  private func observe() {
    let center = NotificationCenter.default
    let queue = self.queue
    observers = [
      center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil) { [weak self] _ in
        queue.async { self?.engineChanged() }
      },
      center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) { [weak self] note in
        let info = note.userInfo
        let type = (info?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init)
        let options = (info?[AVAudioSessionInterruptionOptionKey] as? UInt).map(AVAudioSession.InterruptionOptions.init)
        queue.async {
          if type == .began {
            self?.interruptionBegan()
          } else if type == .ended {
            self?.interruptionEnded(shouldResume: options?.contains(.shouldResume) ?? false)
          }
        }
      },
      center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil) { [weak self] _ in
        queue.async { self?.appBecameActive() }
      },
    ]
  }

  private func engineChanged() {
    // Running again already if a new utterance restarted it first.
    if !engine.isRunning { recover() }
  }

  private func interruptionBegan() {
    isInterrupted = true
    epoch += 1
  }

  private func interruptionEnded(shouldResume: Bool) {
    guard isInterrupted else { return }
    isInterrupted = false
    if shouldResume {
      recover()
    } else {
      abandon()
    }
  }

  /// iOS doesn't promise to announce the end of an interruption, and stops the
  /// engine of a suspended app, so check here too.
  private func appBecameActive() {
    guard utterance != nil else { return }
    if isInterrupted {
      // Fails, and goes on waiting, if the other app still has the audio.
      try? resume()
    } else if !engine.isRunning {
      recover()
    }
  }

  // MARK: - Utterances

  /// Starts the engine ahead of the first utterance.
  func prepare() throws {
    try queue.sync { try start() }
  }

  /// Makes `id` the current utterance, unless a newer one already is. Audio still
  /// playing from the one before is heard first. Throws if audio can't be played
  /// now.
  func begin(_ id: Int64, onDone: @escaping () -> Void) throws {
    try queue.sync {
      guard id > latestId else { return }
      latestId = id
      let unheard = utterance?.pending ?? []
      utterance = nil
      let epochBefore = epoch
      try start()
      utterance = Utterance(id: id, onDone: onDone, pending: unheard)
      if epoch != epochBefore { unheard.forEach(schedule) }
    }
  }

  /// Queues audio for `id`, copying it before returning.
  func enqueue(_ samples: UnsafePointer<Float>, count: Int, for id: Int64) {
    let size = max(1, Int(format.sampleRate * Self.bufferSeconds))
    let buffers = stride(from: 0, to: count, by: size).compactMap { offset -> AVAudioPCMBuffer? in
      let length = min(size, count - offset)
      guard let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(length)),
            let channel = pcm.floatChannelData else { return nil }
      pcm.frameLength = AVAudioFrameCount(length)
      channel[0].update(from: samples + offset, count: length)
      return pcm
    }

    queue.async {
      guard let current = self.utterance, current.id == id, !current.isAbandoned else { return }
      let added = buffers.map { pcm -> Buffer in
        self.nextBufferId += 1
        return Buffer(id: self.nextBufferId, pcm: pcm)
      }
      self.utterance?.pending += added
      if self.engine.isRunning && !self.isInterrupted && !self.isRecovering {
        added.forEach(self.schedule)
      } else {
        // Recovery schedules everything pending, these included.
        self.recover()
      }
    }
  }

  /// No more audio is coming for `id`: its onDone runs once the rest is heard.
  func complete(_ id: Int64) {
    queue.async {
      guard self.utterance?.id == id else { return }
      self.utterance?.isComplete = true
      self.finishIfHeard()
    }
  }

  /// Silences every utterance up to `id`. Their onDone never runs.
  func cancel(upTo id: Int64) {
    queue.sync {
      latestId = max(latestId, id)
      if let current = utterance, current.id > id { return }
      utterance = nil
      epoch += 1
      node.stop()
    }
  }

  /// Stops for good and gives up the audio session.
  func close() {
    queue.sync { shutDown() }
  }

  // MARK: - On `queue`

  private func start() throws {
    guard !isClosed else { throw RuntimeError.error(withMessage: "The voice has been destroyed.") }
    try AudioSession.preparePlayback(beforeChange: {
      self.epoch += 1
      self.node.stop()
      self.engine.stop()
    })
    if !engine.isRunning {
      epoch += 1
      node.stop()
      try engine.start()
    }
    // play() raises an exception if the engine isn't running.
    if !node.isPlaying { node.play() }
    isInterrupted = false
    isRecovering = false
  }

  /// Restarts the engine and plays everything that hasn't been heard.
  private func resume() throws {
    epoch += 1
    node.stop()
    try start()
    utterance?.pending.forEach(schedule)
    playerLog.info("Resumed playback after the audio engine stopped")
  }

  private func schedule(_ buffer: Buffer) {
    let epoch = self.epoch
    let queue = self.queue
    node.scheduleBuffer(
      buffer.pcm, at: nil, options: [], completionCallbackType: .dataPlayedBack
    ) { [weak self] _ in
      queue.async { self?.heard(buffer.id, epoch: epoch) }
    }
  }

  private func heard(_ bufferId: Int, epoch: Int) {
    guard epoch == self.epoch else { return }
    // An engine that stops by itself may complete its buffers unheard.
    guard engine.isRunning else {
      recover()
      return
    }
    utterance?.pending.removeAll { $0.id == bufferId }
    finishIfHeard()
  }

  private func finishIfHeard() {
    guard let done = utterance, done.isComplete, done.pending.isEmpty else { return }
    utterance = nil
    DispatchQueue.main.async { done.onDone() }
  }

  /// Gets what hasn't been heard playing again after the engine stopped. During
  /// an interruption that waits until it ends.
  private func recover() {
    guard !isRecovering, !isInterrupted else { return }
    isRecovering = true
    attemptRecovery(1)
  }

  private func attemptRecovery(_ attempt: Int) {
    // A new speak() may have restarted the engine while this waited to retry.
    guard isRecovering else { return }
    guard !isClosed, !isInterrupted, utterance?.pending.isEmpty == false else {
      isRecovering = false
      return
    }
    do {
      try resume()
    } catch {
      // The session can take a moment to settle, and a call can stop the engine
      // before its interruption is announced.
      guard attempt < Self.maxAttempts else {
        isRecovering = false
        playerLog.error("Couldn't resume playback: \(error)")
        abandon()
        return
      }
      queue.asyncAfter(deadline: .now() + Self.retryDelay) { [weak self] in
        self?.attemptRecovery(attempt + 1)
      }
    }
  }

  /// Skips the rest of the utterance, so that onDone still runs.
  private func abandon() {
    epoch += 1
    node.stop()
    utterance?.pending = []
    utterance?.isAbandoned = true
    finishIfHeard()
  }

  private func shutDown() {
    guard !isClosed else { return }
    isClosed = true
    observers.forEach(NotificationCenter.default.removeObserver)
    observers = []
    utterance = nil
    epoch += 1
    node.stop()
    engine.stop()
    AudioSession.removePlayer()
  }
}
