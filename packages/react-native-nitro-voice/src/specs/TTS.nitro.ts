import type { HybridObject } from 'react-native-nitro-modules'
import type { ExecutionProvider } from './Common.nitro'

/**
 * TTS model families.
 *
 * - `vits` — VITS / Piper
 * - `kokoro` — Kokoro
 * - `kitten` — KittenTTS. Same layout as Kokoro; the nano build is ~25 MB
 * - `matcha` — Matcha (acoustic model + separate vocoder)
 */
export type TTSModelType = 'vits' | 'kokoro' | 'kitten' | 'matcha'

/**
 * Model files, overriding the defaults. `NitroTTS.create` fills this in by
 * inspecting the directory.
 *
 * Each entry is a filename within `modelDir` or an absolute path, so a file
 * shared between voices (a lexicon, a Matcha vocoder) can live outside the
 * model directory.
 */
export interface TTSModelFiles {
  model?: string
  tokens?: string
  voices?: string
  acousticModel?: string
  vocoder?: string
  /**
   * Word-to-phoneme lexicon. sherpa-onnx 2.x has no built-in phonemizer, so
   * text input produces no audio without one. A comma-separated list loads
   * several (e.g. one per language).
   *
   * Words missing from the lexicon are skipped, not spelled out.
   */
  lexicon?: string
  /**
   * Rules that write numbers, dates and the like out as words (`.fst` files),
   * as a comma-separated list applied from left to right. Without them, digits
   * are skipped like any word the lexicon doesn't have, except for English
   * lexicons: `speak()` writes numbers out in English for those itself.
   *
   * Set this for bundles that come with such files: which ones to load depends
   * on the language being spoken, so only a file called `rule.fst` is used on
   * its own. For Chinese, use upstream's order:
   * `phone-zh.fst,date-zh.fst,number-zh.fst`.
   */
  ruleFsts?: string
}

export interface TTSConfig {
  modelDir: string
  type: TTSModelType
  speakerId?: number
  speed?: number
  /**
   * Play the generated audio through the device speaker (default: true).
   *
   * Set this to `false` when you want to route the PCM delivered to
   * `onAudioChunk` into your own audio player — leaving it enabled would
   * play the same audio twice.
   */
  playback?: boolean
  /** Model files. Resolved automatically when omitted. */
  files?: TTSModelFiles
  /** Execution provider (default: `cpu`). */
  provider?: ExecutionProvider
  /** ONNX Runtime threads (default: 2). Clamped to 1–8. */
  numThreads?: number
}

export interface TTS extends HybridObject<{ ios: 'swift'; android: 'kotlin' }> {
  /**
   * Initialize the TTS engine with a model config.
   * Must be called before speak().
   */
  initialize(config: TTSConfig): Promise<void>

  /**
   * Generate speech from text, given as one or more passages that are generated
   * in order and played without a gap.
   *
   * - `onAudioChunk` — PCM Float32, delivered as it is generated.
   * - `onGenerated` — every sample has been produced. If the library is
   *   playing the audio, most of it has NOT been heard yet.
   * - `onDone` — playback finished. This is the one to use before reopening
   *   the microphone or tearing the engine down. When `playback` is false
   *   there is nothing to wait for, so it fires immediately after
   *   `onGenerated`.
   *
   * Rejects if the model produced no audio — almost always a missing lexicon,
   * or text made entirely of words the lexicon doesn't contain.
   */
  speak(
    passages: string[],
    onAudioChunk: (samples: ArrayBuffer, sampleRate: number) => void,
    onGenerated: () => void,
    onDone: () => void
  ): Promise<void>

  /** Stop generation and playback. Neither `onGenerated` nor `onDone` fires. */
  stop(): Promise<void>

  /** Release all native resources. The instance cannot be reused after this. */
  destroy(): Promise<void>

  /** The sample rate of the loaded TTS model's output audio. */
  readonly sampleRate: number

  /** The number of speakers supported by the loaded model. */
  readonly numSpeakers: number
}
