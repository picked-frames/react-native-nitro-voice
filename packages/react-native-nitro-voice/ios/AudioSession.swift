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
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothHFP])
    try session.setActive(true)
    setForCapture = true
    captures += 1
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

  /// Lets other apps' audio resume. Call with the lock held.
  private static func deactivateIfUnused() {
    guard captures == 0, players == 0 else { return }
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }
}
