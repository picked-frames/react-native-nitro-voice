import type { STTModelType, TTSModelType, VADModel } from 'react-native-nitro-voice'

export type ModelKind = 'stt' | 'tts' | 'vad' | 'llm'

/**
 * A model in the catalog.
 *
 * Archives are hosted with their **upstream filenames unchanged**. The library
 * resolves which file is the encoder, which is int8 and so on, so the catalog is
 * an integration test for that resolver rather than a way to dodge it. Archives
 * are repacked from .tar.bz2 to .zip because React Native can't read bz2
 * without another native dependency, and `espeak-ng-data` is dropped because
 * sherpa-onnx 2.x ignores it (it is also GPL-3.0). A licence file is added
 * where upstream ships none. Nothing else changes — see
 * `scripts/stage-models.sh`.
 */
export interface CatalogModel {
  id: string
  kind: ModelKind
  label: string
  /** Maps to STTModelType / TTSModelType / VADModel. Absent for `llm`. */
  type?: STTModelType | TTSModelType | VADModel
  languages?: string[]
  /** STT only: usable with startStreaming(). */
  streaming?: boolean
  sizeBytes: number
  license: string
  /** Surfaced in the UI — e.g. Whisper's silence hallucinations. */
  notes?: string

  /**
   * Separately published upstream files saved into the same directory after
   * the main download, under their upstream names — e.g. the shared English
   * lexicon that sherpa-onnx 2.x voices need, which upstream publishes once
   * rather than inside each voice's bundle. Counted in `sizeBytes`.
   */
  extras?: { url: string; as: string; sizeBytes: number; upstream?: string }[]

  download:
    | {
        form: 'archive'
        /** Zip, repacked from upstream. Inner filenames unchanged. */
        url: string
        /** Bundles usually wrap everything in one directory; unwrap it. */
        stripRoot?: boolean
      }
    | {
        form: 'file'
        url: string
        /** Filename to save as. */
        as: string
      }

  /** The original artifact, for provenance and re-verification. */
  upstream?: string
}

export interface Catalog {
  version: number
  updated: string
  models: CatalogModel[]
}

export type ModelState =
  | { status: 'absent' }
  | { status: 'downloading'; progress: number; receivedBytes: number }
  | { status: 'extracting' }
  | { status: 'ready'; path: string; sizeBytes: number }
  | { status: 'failed'; error: string }
