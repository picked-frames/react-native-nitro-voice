import type { HybridObject } from 'react-native-nitro-modules'

export interface AudioConfig {
  /**
   * Capture sample rate in Hz (default: 16000 — what every bundled model
   * expects). Android requests this rate from the hardware directly; iOS
   * converts from the device's native rate.
   */
  sampleRate?: number
}

/**
 * Raw microphone capture.
 *
 * `NitroSTT` uses this internally, but it's exposed so an app can own the
 * recognition step — feeding a cloud STT service, recording, or running a
 * custom model — while still getting native capture and, via `NitroVAD`,
 * native endpointing. Audio frames are delivered as zero-copy ArrayBuffers
 * of 32-bit float PCM, mono.
 */
export interface Audio extends HybridObject<{
  ios: 'swift'
  android: 'kotlin'
}> {
  initialize(config: AudioConfig): Promise<void>

  /**
   * Start capturing. `onFrame` is called from a native audio thread with
   * mono Float32 PCM. Frames are ~512 samples; do not assume an exact size.
   *
   * On iOS, a phone call or a change of audio route pauses capture. It resumes
   * by itself, starting with up to 3 seconds of silence in place of the gap.
   */
  start(
    onFrame: (samples: ArrayBuffer, sampleRate: number) => void
  ): Promise<void>

  stop(): void

  /** The sample rate frames are actually delivered at. 0 before `initialize`. */
  readonly sampleRate: number

  destroy(): void
}
