import type { HybridObject } from 'react-native-nitro-modules'
import type { ExecutionProvider } from './Common.nitro'

/**
 * VAD model family.
 *
 * - `silero` — Silero VAD. 512-sample window, so one decision every 32 ms
 *   at 16 kHz. ~2.2 MB. MIT.
 * - `ten` — TEN VAD. 256-sample window (16 ms), ~300 KB, and noticeably
 *   quicker on speech→silence transitions.
 *
 *   Two caveats before choosing it. Its licence is Apache-2.0 *plus* an
 *   Agora non-compete and a single-application deployment clause — read it,
 *   and note this library deliberately does not redistribute the weights.
 *   Separately, sherpa-onnx's implementation hardcodes the pitch feature to
 *   zero rather than computing it, so the vendor's published accuracy
 *   numbers do not transfer; the latency advantage is architectural and does.
 */
export type VADModel = 'silero' | 'ten'

export interface VADConfig {
  /** Path to the VAD `.onnx` file. */
  modelPath: string
  /** Model family (default: `silero`). Must match the file at `modelPath`. */
  model?: VADModel
  /** Speech probability threshold, 0–1 (default: 0.5). */
  threshold?: number
  /** Seconds of trailing silence that end a segment (default: 0.5). */
  minSilenceDuration?: number
  /** Shortest run of speech that counts as speech, in seconds (default: 0.25). */
  minSpeechDuration?: number
  /** Force a segment to end after this many seconds (default: 20). */
  maxSpeechDuration?: number
  /** Execution provider (default: `cpu`, which is almost always correct here). */
  provider?: ExecutionProvider
  /** ONNX Runtime threads (default: 1). */
  numThreads?: number
}

export interface VAD
  extends HybridObject<{ ios: 'swift'; android: 'kotlin' }> {
  /**
   * Initialize the VAD engine with config.
   * Must be called before start/processChunk.
   */
  initialize(config: VADConfig): Promise<void>

  /**
   * Start VAD detection with callbacks.
   * Returns a cleanup function that stops detection when called.
   */
  start(
    onSpeechStart: () => void,
    onSpeechEnd: (audio: ArrayBuffer) => void
  ): () => void

  /**
   * Feed PCM audio (16kHz mono Float32) to the VAD.
   *
   * Any chunk length is accepted — samples are buffered internally and fed to
   * the model exactly one `windowSize` window at a time, which is what
   * sherpa-onnx requires. Passing a whole multi-window chunk straight through
   * would collapse it into a single speech/non-speech decision.
   */
  processChunk(samples: ArrayBuffer): void

  /**
   * Window size in samples for the loaded model — 512 for Silero, 256 for
   * TEN. Also the detection granularity. 0 before `initialize`.
   */
  readonly windowSize: number

  /** Reset the VAD state, clearing any accumulated audio. */
  reset(): void

  /** Release all native resources. The instance cannot be reused after this. */
  destroy(): void
}
