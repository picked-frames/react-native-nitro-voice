import { NitroModules } from 'react-native-nitro-modules'
import type { ExecutionProvider } from './specs/Common.nitro'
import type {
  STT,
  STTConfig,
  STTModelFiles,
  STTModelType,
} from './specs/STT.nitro'
import type {
  TTS,
  TTSConfig,
  TTSModelFiles,
  TTSModelType,
} from './specs/TTS.nitro'
import type { VAD, VADConfig, VADModel } from './specs/VAD.nitro'
import type { Audio, AudioConfig } from './specs/Audio.nitro'
import {
  describeModelDir,
  resolveSTTFiles,
  resolveTTSFiles,
} from './modelFiles'
import { straightenApostrophes } from './apostrophes'
import { spellOutNumbers } from './numbers'
import { splitIntoPassages } from './passages'

/**
 * Exposed for debugging: given a model directory, report which file was matched
 * to which role. Useful when a model won't load and you want to see what the
 * library actually found, rather than guessing at filenames.
 */
export { resolveSTTFiles, resolveTTSFiles, describeModelDir }
export { spellOutNumbers }

// Re-export types for consumers
export type {
  AudioConfig,
  ExecutionProvider,
  STTConfig,
  STTModelFiles,
  STTModelType,
  TTSConfig,
  TTSModelFiles,
  TTSModelType,
  VADConfig,
  VADModel,
}

// ─── Shared ─────────────────────────────────────────────────────────────────

const MAX_THREADS = 8

function clampThreads(n: number | undefined, fallback: number): number {
  if (n == null || !Number.isFinite(n)) return fallback
  return Math.min(MAX_THREADS, Math.max(1, Math.floor(n)))
}

/**
 * Init failures surface from sherpa-onnx as a null pointer with no detail.
 * Attach what we looked for and what's actually on disk, which is almost
 * always enough to see the problem.
 */
async function initOrExplain(
  init: () => Promise<void>,
  modelDir: string,
  resolved: Record<string, string | undefined>
): Promise<void> {
  try {
    await init()
  } catch (e) {
    const original = e instanceof Error ? e.message : String(e)
    throw new Error(`${original}\n\n${describeModelDir(modelDir, resolved)}`)
  }
}

// ─── STT ────────────────────────────────────────────────────────────────────

export interface STTStreamingCallbacks {
  onPartial: (text: string) => void
  onFinal: (text: string) => void
}

export interface STTVADCallbacks {
  onTranscript: (text: string) => void
}

export interface STTOptions {
  /** Start device microphone automatically (default: true). Set to false when using feedAudio(). */
  mic?: boolean
}

export class NitroSTT {
  private hybrid: STT
  private micActive = false

  private constructor(hybrid: STT) {
    this.hybrid = hybrid
  }

  static async create(config: STTConfig): Promise<NitroSTT> {
    const files = resolveSTTFiles(config.modelDir, config.type, config.files)
    const resolved: STTConfig = {
      ...config,
      files,
      numThreads: clampThreads(config.numThreads, 2),
    }
    const hybrid = NitroModules.createHybridObject<STT>('STT')
    await initOrExplain(
      () => hybrid.initialize(resolved),
      config.modelDir,
      files as Record<string, string | undefined>
    )
    return new NitroSTT(hybrid)
  }

  async startStreaming(
    callbacks: STTStreamingCallbacks,
    options?: STTOptions
  ): Promise<void> {
    await this.hybrid.startStreaming(callbacks.onPartial, callbacks.onFinal)
    if (options?.mic !== false) {
      await this.hybrid.startMic()
      this.micActive = true
    }
  }

  async startVADGated(
    vad: VADConfig,
    callbacks: STTVADCallbacks,
    options?: STTOptions
  ): Promise<void> {
    await this.hybrid.startVADGated(
      { ...vad, numThreads: clampThreads(vad.numThreads, 1) },
      callbacks.onTranscript
    )
    if (options?.mic !== false) {
      await this.hybrid.startMic()
      this.micActive = true
    }
  }

  feedAudio(samples: ArrayBuffer, sampleRate: number): void {
    this.hybrid.feedAudio(samples, sampleRate)
  }

  async startMic(): Promise<void> {
    await this.hybrid.startMic()
    this.micActive = true
  }

  stopMic(): void {
    this.hybrid.stopMic()
    this.micActive = false
  }

  async stop(): Promise<void> {
    if (this.micActive) {
      this.hybrid.stopMic()
      this.micActive = false
    }
    return this.hybrid.stop()
  }

  async destroy(): Promise<void> {
    if (this.micActive) {
      this.hybrid.stopMic()
      this.micActive = false
    }
    return this.hybrid.destroy()
  }
}

// ─── TTS ────────────────────────────────────────────────────────────────────

export interface TTSCallbacks {
  /** PCM Float32, delivered as it is generated. */
  onAudioChunk?: (samples: ArrayBuffer, sampleRate: number) => void
  /**
   * Every sample has been produced. If the library is playing the audio,
   * most of it has not been heard yet — use `onDone` for that.
   */
  onGenerated?: () => void
  /**
   * Playback finished. Use this before reopening the microphone or tearing
   * the engine down. Fires immediately after `onGenerated` when
   * `playback: false`.
   */
  onDone?: () => void
}

const noop = () => {}

/**
 * Whether the voice reads English from a lexicon, so it says numbers only once
 * they are written out as words. KittenTTS only speaks English; for the others,
 * every lexicon's filename has to say so (`lexicon-en-us.txt`,
 * `lexicon-gb-en.txt`). Rule files do the writing out themselves.
 */
function speaksEnglishFromLexicon(
  type: TTSModelType,
  files: TTSModelFiles
): boolean {
  if (files.ruleFsts) return false
  if (type === 'kitten') return true
  const names = (files.lexicon ?? '')
    .split(',')
    .map((path) => path.trim().split('/').pop() ?? '')
    .filter(Boolean)
  return names.length > 0 && names.every((n) => /(^|[-_.])en([-_.]|$)/i.test(n))
}

export class NitroTTS {
  private hybrid: TTS
  private readonly type: TTSModelType
  private readonly writeOutNumbers: boolean
  /** Ends the wait of the latest `speakUntilDone`: cut short, its `onDone` never fires. */
  private endWait: () => void = noop

  private constructor(
    hybrid: TTS,
    type: TTSModelType,
    writeOutNumbers: boolean
  ) {
    this.hybrid = hybrid
    this.type = type
    this.writeOutNumbers = writeOutNumbers
  }

  static async create(config: TTSConfig): Promise<NitroTTS> {
    const files = resolveTTSFiles(config.modelDir, config.type, config.files)
    const resolved: TTSConfig = {
      ...config,
      files,
      numThreads: clampThreads(config.numThreads, 2),
    }
    const hybrid = NitroModules.createHybridObject<TTS>('TTS')
    await initOrExplain(
      () => hybrid.initialize(resolved),
      config.modelDir,
      files as Record<string, string | undefined>
    )
    return new NitroTTS(
      hybrid,
      config.type,
      speaksEnglishFromLexicon(config.type, files)
    )
  }

  /**
   * Generate (and, unless `playback: false`, play) speech.
   *
   * Resolves when generation finishes — which is well before playback does.
   * Await `onDone` if you need the audio to have actually finished.
   *
   * Curly apostrophes inside words ("you’ll") are straightened first, since
   * lexicons only have the straight ones. For an English voice that reads from
   * a lexicon, numbers, times, money and the like are also written out as
   * words (see `spellOutNumbers`).
   */
  async speak(text: string, callbacks: TTSCallbacks = {}): Promise<void> {
    // The native side drops whatever was being spoken.
    this.endWait()
    const straight = straightenApostrophes(text)
    const words = this.writeOutNumbers ? spellOutNumbers(straight) : straight
    return this.hybrid.speak(
      splitIntoPassages(words, this.type),
      callbacks.onAudioChunk ?? noop,
      callbacks.onGenerated ?? noop,
      callbacks.onDone ?? noop
    )
  }

  /**
   * Convenience: resolves when playback has finished, not just generation.
   *
   * Also resolves when `stop()`, `destroy()` or another `speak()` cuts it short.
   * `onDone` doesn't fire then, which is how to tell the two apart.
   */
  speakUntilDone(text: string, callbacks: TTSCallbacks = {}): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const onDone = () => {
        callbacks.onDone?.()
        resolve()
      }
      this.speak(text, { ...callbacks, onDone }).catch(reject)
      this.endWait = resolve
    })
  }

  async stop(): Promise<void> {
    // Read first: new speech can start while this one is stopping.
    const endWait = this.endWait
    await this.hybrid.stop().finally(endWait)
  }

  async destroy(): Promise<void> {
    await this.hybrid.destroy().finally(this.endWait)
  }

  get sampleRate(): number {
    return this.hybrid.sampleRate
  }

  get numSpeakers(): number {
    return this.hybrid.numSpeakers
  }
}

// ─── VAD ────────────────────────────────────────────────────────────────────

export interface VADCallbacks {
  onSpeechStart: () => void
  onSpeechEnd: (audio: ArrayBuffer) => void
}

export class NitroVAD {
  private hybrid: VAD

  private constructor(hybrid: VAD) {
    this.hybrid = hybrid
  }

  static async create(config: VADConfig): Promise<NitroVAD> {
    const hybrid = NitroModules.createHybridObject<VAD>('VAD')
    await hybrid.initialize({
      ...config,
      numThreads: clampThreads(config.numThreads, 1),
    })
    return new NitroVAD(hybrid)
  }

  start(callbacks: VADCallbacks): () => void {
    return this.hybrid.start(callbacks.onSpeechStart, callbacks.onSpeechEnd)
  }

  processChunk(samples: ArrayBuffer): void {
    this.hybrid.processChunk(samples)
  }

  /** Detection granularity in samples — 512 for Silero, 256 for TEN. */
  get windowSize(): number {
    return this.hybrid.windowSize
  }

  reset(): void {
    this.hybrid.reset()
  }

  destroy(): void {
    this.hybrid.destroy()
  }
}

// ─── Audio ──────────────────────────────────────────────────────────────────

export interface AudioCallbacks {
  onFrame: (samples: ArrayBuffer, sampleRate: number) => void
}

/**
 * Microphone capture on its own.
 *
 * `NitroSTT` uses this internally; it's exposed so an app can own the
 * recognition step — a cloud STT service, a recording, a custom model —
 * while still getting native capture and, with `NitroVAD`, native
 * endpointing. Nothing here touches the network.
 */
export class NitroAudio {
  private hybrid: Audio
  private running = false

  private constructor(hybrid: Audio) {
    this.hybrid = hybrid
  }

  static async create(config: AudioConfig = {}): Promise<NitroAudio> {
    const hybrid = NitroModules.createHybridObject<Audio>('Audio')
    await hybrid.initialize(config)
    return new NitroAudio(hybrid)
  }

  async start(callbacks: AudioCallbacks): Promise<void> {
    await this.hybrid.start(callbacks.onFrame)
    this.running = true
  }

  stop(): void {
    if (this.running) {
      this.hybrid.stop()
      this.running = false
    }
  }

  get sampleRate(): number {
    return this.hybrid.sampleRate
  }

  destroy(): void {
    this.stop()
    this.hybrid.destroy()
  }
}
