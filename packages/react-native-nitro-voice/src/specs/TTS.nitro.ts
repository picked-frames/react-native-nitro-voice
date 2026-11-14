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
 * Explicit filenames within `modelDir`, overriding the defaults.
 * `NitroTTS.create` fills this in by inspecting the directory.
 */
export interface TTSModelFiles {
  model?: string
  tokens?: string
  voices?: string
  acousticModel?: string
  vocoder?: string
  lexicon?: string
  /** Directory name for espeak-ng data (usually `espeak-ng-data` or `data`). */
  dataDir?: string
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
  /** Filenames within `modelDir`. Resolved automatically when omitted. */
  files?: TTSModelFiles
  /** Execution provider (default: `cpu`). */
  provider?: ExecutionProvider
  /** ONNX Runtime threads (default: 2). Clamped to 1–8. */
  numThreads?: number
}

export interface TTS
  extends HybridObject<{ ios: 'swift'; android: 'kotlin' }> {
  /**
   * Initialize the TTS engine with a model config.
   * Must be called before speak().
   */
  initialize(config: TTSConfig): Promise<void>

  /**
   * Generate speech from text.
   *
   * - `onAudioChunk` — PCM Float32, delivered as it is generated.
   * - `onGenerated` — every sample has been produced. If the library is
   *   playing the audio, most of it has NOT been heard yet.
   * - `onDone` — playback finished. This is the one to use before reopening
   *   the microphone or tearing the engine down. When `playback` is false
   *   there is nothing to wait for, so it fires immediately after
   *   `onGenerated`.
   */
  speak(
    text: string,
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
