import { NitroModules } from 'react-native-nitro-modules'
import type { Files } from './specs/Files.nitro'
import type { STTModelFiles, STTModelType } from './specs/STT.nitro'
import type { TTSModelFiles, TTSModelType } from './specs/TTS.nitro'

let filesHybrid: Files | undefined
function fs(): Files {
  if (!filesHybrid) filesHybrid = NitroModules.createHybridObject<Files>('Files')
  return filesHybrid
}

/**
 * Model-zoo bundles rarely use plain filenames. Real examples:
 *
 *   sherpa-onnx-whisper-tiny.en/     tiny.en-encoder.int8.onnx, tiny.en-tokens.txt
 *   icefall-asr-...-stateless7/      encoder-epoch-30-avg-4.int8.onnx
 *   sherpa-onnx-paraformer-zh/       model.int8.onnx
 *   sherpa-onnx-nemo-parakeet-tdt/   encoder.int8.onnx, decoder.int8.onnx
 *
 * Rather than make every consumer rename files after unzipping, we look at
 * what's actually in the directory and match by role.
 */

const ONNX = /\.onnx$/i
const isInt8 = (n: string) => /\.int8\.onnx$/i.test(n)

/**
 * Pick the best filename for a role.
 *
 * `preferInt8` follows sherpa-onnx's own model presets, which pair an int8
 * encoder and joiner with an fp32 decoder — the decoder is the part that
 * suffers most from quantization.
 */
function pick(
  names: string[],
  matches: (n: string) => boolean,
  preferInt8: boolean
): string | undefined {
  const candidates = names.filter((n) => ONNX.test(n) && matches(n))
  if (candidates.length === 0) return undefined
  if (candidates.length === 1) return candidates[0]

  const int8 = candidates.filter(isInt8)
  const full = candidates.filter((n) => !isInt8(n))
  const preferred = preferInt8 ? int8 : full
  const fallback = preferInt8 ? full : int8

  // Shortest name wins within a tier: `encoder.onnx` beats
  // `encoder-epoch-30-avg-4.onnx` when a bundle somehow ships both.
  const byLength = (a: string, b: string) => a.length - b.length
  return (
    [...preferred].sort(byLength)[0] ?? [...fallback].sort(byLength)[0]
  )
}

const has = (needle: string) => (n: string) => n.toLowerCase().includes(needle)

/** A single-file model: an .onnx that isn't a component of a multi-file model. */
const isStandaloneModel = (n: string) => {
  const l = n.toLowerCase()
  return (
    !l.includes('encoder') &&
    !l.includes('decoder') &&
    !l.includes('joiner') &&
    !l.includes('vocoder') &&
    !l.includes('voco') &&
    !l.includes('preprocess') &&
    !l.includes('vad')
  )
}

function pickTokens(names: string[]): string | undefined {
  const txt = names.filter((n) => /\.txt$/i.test(n))
  return (
    txt.find((n) => n.toLowerCase() === 'tokens.txt') ??
    txt.filter((n) => n.toLowerCase().includes('tokens')).sort((a, b) => a.length - b.length)[0]
  )
}

const MULTI_FILE_STT: STTModelType[] = ['transducer', 'nemo_transducer']

/** Resolve STT model filenames by inspecting `modelDir`. */
export function resolveSTTFiles(
  modelDir: string,
  type: STTModelType,
  overrides?: STTModelFiles
): STTModelFiles {
  const names = fs().list(modelDir)
  const out: STTModelFiles = { tokens: pickTokens(names) }

  if (MULTI_FILE_STT.includes(type)) {
    out.encoder = pick(names, has('encoder'), true)
    out.decoder = pick(names, has('decoder'), false)
    out.joiner = pick(names, has('joiner'), true)
  } else if (type === 'whisper') {
    out.encoder = pick(names, has('encoder'), true)
    out.decoder = pick(names, has('decoder'), false)
  } else if (type === 'paraformer') {
    // Streaming paraformer is an encoder/decoder pair; offline is one file.
    // Only report the roles this bundle uses, so the other form's files
    // don't show up as missing.
    const encoder = pick(names, has('encoder'), true)
    const decoder = pick(names, has('decoder'), false)
    if (encoder || decoder) {
      out.encoder = encoder
      out.decoder = decoder
    } else {
      out.model = pick(names, isStandaloneModel, true)
    }
  } else {
    out.model = pick(names, isStandaloneModel, true)
  }

  return { ...out, ...stripUndefined(overrides) }
}

/** Resolve TTS model filenames by inspecting `modelDir`. */
export function resolveTTSFiles(
  modelDir: string,
  type: TTSModelType,
  overrides?: TTSModelFiles
): TTSModelFiles {
  const names = fs().list(modelDir)
  const out: TTSModelFiles = { tokens: pickTokens(names) }

  if (type === 'matcha') {
    out.vocoder = pick(names, (n) => n.toLowerCase().includes('voco'), true)
    out.acousticModel = pick(
      names,
      (n) => !n.toLowerCase().includes('voco'),
      true
    )
  } else {
    out.model = pick(names, isStandaloneModel, true)
  }

  if (type === 'kokoro' || type === 'kitten') {
    out.voices =
      names.find((n) => n.toLowerCase() === 'voices.bin') ??
      names.find((n) => n.toLowerCase().includes('voices'))
  }

  // Set even when nothing matches, so a missing lexicon shows up as a gap in
  // the resolved files rather than as silence at speak() time.
  out.lexicon = pickLexicon(names)

  return { ...out, ...stripUndefined(overrides) }
}

/**
 * `lexicon.txt`, else the only `lexicon*.txt` (e.g. upstream's shared
 * `lexicon-en-us.txt` dropped next to a voice). Bundles with several — Kokoro
 * multi-lang ships one per language — are left to `files.lexicon`, because
 * which ones to load depends on the languages being spoken.
 */
function pickLexicon(names: string[]): string | undefined {
  const candidates = names.filter((n) => /^lexicon.*\.txt$/i.test(n))
  return (
    candidates.find((n) => n.toLowerCase() === 'lexicon.txt') ??
    (candidates.length === 1 ? candidates[0] : undefined)
  )
}

function stripUndefined<T extends object>(o?: T): Partial<T> {
  if (!o) return {}
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) {
    if (v !== undefined) out[k] = v
  }
  return out as Partial<T>
}

/**
 * Build a readable error when the engine fails to start, by saying what we
 * looked for and what's actually in the directory. The native failure is a
 * null pointer with no detail, which is otherwise very hard to act on.
 */
export function describeModelDir(
  modelDir: string,
  resolved: Record<string, string | undefined>
): string {
  let names: string[] = []
  try {
    names = fs().list(modelDir)
  } catch {
    // fall through — an unreadable directory is itself the answer
  }

  if (names.length === 0) {
    return `No files found in ${modelDir} — is the path correct, and has the download finished?`
  }

  const missing = Object.entries(resolved)
    .filter(([, v]) => !v)
    .map(([k]) => k)

  const lines = [
    `Model directory: ${modelDir}`,
    `Contains: ${names.join(', ')}`,
  ]
  if (missing.length > 0) {
    lines.push(`Could not find a file for: ${missing.join(', ')}`)
  }
  const used = Object.entries(resolved).filter(([, v]) => v)
  if (used.length > 0) {
    lines.push(
      `Resolved: ${used.map(([k, v]) => `${k}=${v}`).join(', ')}`
    )
  }
  lines.push(
    'Pass `files` in the config to point at specific filenames.'
  )
  return lines.join('\n')
}
