import Foundation
import NitroModules
import OSLog

private let audioLog = Logger(subsystem: "com.nitrovoice", category: "Audio")

/**
 * Microphone capture on its own, for apps that want to own the recognition
 * step while still getting native capture (and, with NitroVAD, native
 * endpointing). Nothing here touches the network.
 */
class HybridAudio: HybridAudioSpec, @unchecked Sendable {

  private var capture: AudioCapture?
  private var configuredRate: Double = 16000
  private var isInitialized = false

  var sampleRate: Double {
    return isInitialized ? configuredRate : 0
  }

  func initialize(config: AudioConfig) throws -> Promise<Void> {
    return Promise.async {
      self.configuredRate = config.sampleRate ?? 16000
      self.isInitialized = true
      audioLog.info("initialize — sampleRate: \(self.configuredRate)")
    }
  }

  func start(
    onFrame: @escaping (_ samples: ArrayBuffer, _ sampleRate: Double) -> Void
  ) throws -> Promise<Void> {
    return Promise.async {
      guard self.isInitialized else {
        throw NSError(domain: "Audio", code: 1, userInfo: [NSLocalizedDescriptionKey: "Not initialized. Call initialize() first."])
      }
      // Replace any previous session rather than stacking taps.
      self.capture?.stop()

      let rate = self.configuredRate
      let capture = AudioCapture(targetSampleRate: rate)
      capture.onAudioChunk = { samples, count in
        guard count > 0 else { return }
        // `samples` points into a transient buffer valid only for this
        // synchronous callback — copy into an owning ArrayBuffer.
        let bytes = count * MemoryLayout<Float>.size
        let buffer = ArrayBuffer.allocate(size: bytes)
        memcpy(buffer.data, samples, bytes)
        onFrame(buffer, rate)
      }
      try capture.start()
      self.capture = capture
      audioLog.info("capture started")
    }
  }

  func stop() throws {
    capture?.stop()
    capture = nil
  }

  func destroy() throws {
    capture?.stop()
    capture = nil
    isInitialized = false
  }
}
