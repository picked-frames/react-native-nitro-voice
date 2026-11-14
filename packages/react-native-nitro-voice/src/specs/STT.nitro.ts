import type { HybridObject } from 'react-native-nitro-modules'
import type { ExecutionProvider } from './Common.nitro'
import type { VADConfig } from './VAD.nitro'

/**
 * Model families supported by the STT engine.
 *
 * Streaming-capable (use with `startStreaming`):
 * `transducer`, `nemo_transducer`, `paraformer`, `nemo_ctc`,
 * `zipformer2_ctc`, `tone_ctc`.
 *
 * Everything else is offline/batch only — use `startVADGated`.
 */
export type STTModelType =
  // ── encoder + decoder + joiner ────────────────────────────────────────────
  /** Zipformer and friends. Streaming or offline. */
  | 'transducer'
  /**
   * NVIDIA NeMo transducers — Parakeet TDT, Nemotron streaming.
   * Identical file layout to `transducer`; selects NeMo's decoding path.
   */
  | 'nemo_transducer'
  // ── encoder + decoder ─────────────────────────────────────────────────────
  /** Streaming or offline. */
  | 'paraformer'
  /** Offline only. Set `language`. Note: prone to hallucinating on silence. */
  | 'whisper'
  // ── single file ───────────────────────────────────────────────────────────
  /** Streaming or offline. */
  | 'nemo_ctc'
  /** Offline. Multilingual; also reports language, emotion and audio events. */
  | 'sense_voice'
  /** Streaming only. The cheapest streaming path available. */
  | 'zipformer2_ctc'
  /** Streaming only. T-One — Russian telephony. */
  | 'tone_ctc'
  /** Offline. */
  | 'zipformer_ctc'
  /** Offline. CTC models exported from WeNet. */
  | 'wenet_ctc'
  /** Offline. 40 Eastern languages plus Chinese dialects. */
  | 'dolphin'
  /** Offline. Meta Omnilingual ASR — 1600+ languages. */
  | 'omnilingual'
  /** Offline. English, medical domain. */
  | 'medasr'
  /** Offline. FireRedASR2 CTC — Mandarin and English. */
  | 'fire_red_asr_ctc'
  /** Offline. TeleSpeech. */
  | 'telespeech_ctc'

/**
 * Explicit filenames within `modelDir`, overriding the defaults.
 *
 * Model-zoo bundles rarely use plain names — you'll see
 * `tiny.en-encoder.int8.onnx` or `encoder-epoch-30-avg-4.int8.onnx`.
 * `NitroSTT.create` fills this in for you by inspecting the directory, so
 * you only need to set it to override that.
 */
export interface STTModelFiles {
  encoder?: string
  decoder?: string
  joiner?: string
  model?: string
  tokens?: string
}

export interface STTConfig {
  /** Directory containing the model files. */
  modelDir: string
  type: STTModelType
  /**
   * Language hint. Required for `whisper`; optional for `sense_voice`.
   * Ignored by every other model type.
   */
  language?: string
  /** Filenames within `modelDir`. Resolved automatically when omitted. */
  files?: STTModelFiles
  /** Execution provider (default: `cpu`). */
  provider?: ExecutionProvider
  /** ONNX Runtime threads (default: 2). Clamped to 1–8. */
  numThreads?: number
}

export interface STT
  extends HybridObject<{ ios: 'swift'; android: 'kotlin' }> {
  /**
   * Initialize the STT engine with a model config.
   * Must be called before start/feedAudio.
   */
  initialize(config: STTConfig): Promise<void>

  /**
   * Start streaming recognition.
   * Emits partial results as recognition progresses and final results at endpoints.
   * Requires a streaming-capable model type.
   */
  startStreaming(
    onPartial: (text: string) => void,
    onFinal: (text: string) => void
  ): Promise<void>

  /**
   * Start VAD-gated batch recognition.
   * Accumulates audio until VAD detects end-of-speech, then runs batch inference.
   * Best paired with an offline model.
   */
  startVADGated(
    vad: VADConfig,
    onTranscript: (text: string) => void
  ): Promise<void>

  /**
   * Feed raw audio samples from an external source.
   * Samples should be PCM — the library resamples to 16kHz mono internally.
   */
  feedAudio(samples: ArrayBuffer, sampleRate: number): void

  /**
   * Start capturing audio from the device microphone.
   * Audio is fed internally to the active recognition mode.
   */
  startMic(): Promise<void>

  /** Stop the device microphone capture. */
  stopMic(): void

  /** Stop the current recognition session (streaming or VAD-gated). */
  stop(): Promise<void>

  /** Release all native resources. The instance cannot be reused after this. */
  destroy(): Promise<void>
}
