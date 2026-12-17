import AVFoundation

/// The app has one AVAudioSession, and capture and playback both need it. Each
/// used to configure it alone: opening the mic reconfigured it and closing the
/// mic deactivated it, and either one stops a voice's AVAudioEngine.
enum AudioSession {

  private static let lock = NSLock()
  private static var captures = 0
  private static var players = 0
  /// The category is the one `beginCapture` set, so it is ours to change back.
  private static var setForCapture = false

  static func beginCapture() throws {
    lock.lock(); defer { lock.unlock() }
    try setCaptureCategory()
    try AVAudioSession.sharedInstance().setActive(true)
    setForCapture = true
    captures += 1
  }

  /// Gets the session back after something took it during a capture. Setting the
  /// category again could stop a voice's engine, so only if it was changed.
  static func resumeCapture() throws {
    lock.lock(); defer { lock.unlock() }
    if AVAudioSession.sharedInstance().category != .playAndRecord {
      try setCaptureCategory()
    }
    try AVAudioSession.sharedInstance().setActive(true)
  }

  static func endCapture() {
    lock.lock(); defer { lock.unlock() }
    captures -= 1
    deactivateIfUnused()
  }

  static func addPlayer() {
    lock.lock(); defer { lock.unlock() }
    players += 1
  }

  static func removePlayer() {
    lock.lock(); defer { lock.unlock() }
    players -= 1
    deactivateIfUnused()
  }

  /// Makes the session ready to play. While the mic is open its category stays,
  /// since it plays too. Once the mic has closed, going back to `.playback`
  /// lets Bluetooth leave its low-quality call mode. `beforeChange` runs first
  /// if the category has to change, because that stops a running engine.
  static func preparePlayback(beforeChange: () -> Void) throws {
    lock.lock(); defer { lock.unlock() }
    let session = AVAudioSession.sharedInstance()
    let canPlay = [.playback, .playAndRecord, .multiRoute].contains(session.category)
    if captures == 0 && (setForCapture || !canPlay) {
      beforeChange()
      try session.setCategory(.playback, mode: .default)
      setForCapture = false
    }
    try session.setActive(true)
  }

  enum Interruption {
    case began
    case ended(shouldResume: Bool)
  }

  /// Reports when something such as a phone call takes the audio and gives it
  /// back, on whichever thread the system uses.
  static func observeInterruptions(_ handler: @escaping (Interruption) -> Void) -> NSObjectProtocol {
    return NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification, object: nil, queue: nil
    ) { note in
      let info = note.userInfo
      let type = (info?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init)
      let options = (info?[AVAudioSessionInterruptionOptionKey] as? UInt).map(AVAudioSession.InterruptionOptions.init)
      switch type {
      case .began: handler(.began)
      case .ended: handler(.ended(shouldResume: options?.contains(.shouldResume) ?? false))
      default: break
      }
    }
  }

  /// Call with the lock held.
  private static func setCaptureCategory() throws {
    try AVAudioSession.sharedInstance().setCategory(
      .playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothHFP]
    )
  }

  /// Lets other apps' audio resume. Call with the lock held.
  private static func deactivateIfUnused() {
    guard captures == 0, players == 0 else { return }
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }
}
