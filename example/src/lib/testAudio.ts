import { useCallback, useEffect, useRef, useState } from 'react'
import { Image } from 'react-native'
import RNFS from 'react-native-fs'
import { log } from './log'
import { getSettings } from './settings'

/**
 * Bundled speech, fed in place of the microphone, so the recognition screens
 * can be tested on a simulator or emulator and give the same result every run.
 * Both clips are LibriSpeech test-clean utterances; see assets/audio/README.md.
 */
const CLIPS = {
  nightfall: {
    source: require('../../assets/audio/nightfall.wav') as number,
    transcript:
      'After early nightfall the yellow lamps would light up here and there the squalid quarter of the brothels',
  },
  scarlet: {
    source: require('../../assets/audio/scarlet-letter.wav') as number,
    transcript:
      'God as a direct consequence of the sin which man thus punished had given her a lovely child whose place was on that same dishonoured bosom to connect her parent for ever with the race and descent of mortals and to be finally a blessed soul in heaven',
  },
}

export type ClipId = keyof typeof CLIPS

/** Long enough for a streaming endpoint (1.2 s) to fire between two clips. */
const PAUSE_S = 1.5

export interface TestAudio {
  id: string
  /** Fits a segmented-control segment on the narrowest phone. */
  label: string
  /** Shown under the control for the selected option. */
  detail: string
  clips: ClipId[]
}

export const TEST_AUDIO: TestAudio[] = [
  { id: 'nightfall', label: 'Short', detail: '6.6 s', clips: ['nightfall'] },
  { id: 'scarlet', label: 'Long', detail: '16.7 s', clips: ['scarlet'] },
  {
    id: 'both',
    label: 'Both',
    detail: `6.6 s, a ${PAUSE_S} s pause, then 16.7 s`,
    clips: ['nightfall', 'scarlet'],
  },
]

export const testAudioById = (id: string | undefined): TestAudio => TEST_AUDIO.find((t) => t.id === id) ?? TEST_AUDIO[0]

export const clipTranscript = (id: ClipId) => CLIPS[id].transcript

const RATE = 16000
/** 100 ms per feed. The mic delivers ~32 ms frames, but nothing downstream cares. */
const CHUNK = RATE / 10
const TICK_MS = 50
/**
 * Long enough for the largest "min silence" the VAD slider allows (2 s) plus
 * margin, so the last utterance is always closed off.
 */
const TAIL_S = 3

// ─── Loading ────────────────────────────────────────────────────────────────

/**
 * Reads a Metro asset as base64. Debug builds serve it from Metro over HTTP;
 * release builds embed it as a file in the iOS bundle or an Android raw
 * resource. Done by hand rather than with expo-asset, which this app doesn't
 * otherwise depend on.
 */
async function readAssetBase64(source: number): Promise<string> {
  const { uri } = Image.resolveAssetSource(source)
  if (/^https?:\/\//.test(uri)) {
    const dest = `${RNFS.CachesDirectoryPath}/test-audio-${source}.wav`
    const res = await RNFS.downloadFile({ fromUrl: uri, toFile: dest }).promise
    if (res.statusCode !== 200) throw new Error(`Could not load test audio: HTTP ${res.statusCode} from ${uri}`)
    return RNFS.readFile(dest, 'base64')
  }
  if (uri.startsWith('file://')) return RNFS.readFile(decodeURIComponent(uri.slice('file://'.length)), 'base64')
  // Android release: a res/raw resource name, which readFileRes wants with an extension.
  return RNFS.readFileRes(`${uri}.wav`, 'base64')
}

/** 16-bit PCM WAV at 16 kHz → mono Float32. Enough for the bundled clips; not a general decoder. */
function decodeWav(base64: string): Float32Array {
  const bin = atob(base64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const view = new DataView(bytes.buffer)
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3])
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Test audio is not a WAV file.')

  let format = 0
  let channels = 1
  let rate = 0
  let bits = 0
  for (let off = 12; off + 8 <= bytes.length;) {
    const id = tag(off)
    const size = view.getUint32(off + 4, true)
    const body = off + 8
    if (id === 'fmt ') {
      format = view.getUint16(body, true)
      channels = view.getUint16(body + 2, true)
      rate = view.getUint32(body + 4, true)
      bits = view.getUint16(body + 14, true)
    } else if (id === 'data') {
      if (format !== 1 || bits !== 16)
        throw new Error(`Test audio must be 16-bit PCM (got format ${format}, ${bits}-bit).`)
      if (rate !== RATE) throw new Error(`Test audio must be ${RATE} Hz (got ${rate} Hz).`)
      const frames = Math.floor(Math.min(size, bytes.length - body) / 2 / channels)
      const out = new Float32Array(frames)
      for (let i = 0; i < frames; i++) {
        let sum = 0
        for (let ch = 0; ch < channels; ch++) sum += view.getInt16(body + (i * channels + ch) * 2, true)
        out[i] = sum / channels / 32768
      }
      return out
    }
    off = body + size + (size & 1)
  }
  throw new Error('Test audio has no data chunk.')
}

const decoded = new Map<ClipId, Promise<Float32Array>>()

function loadClip(id: ClipId): Promise<Float32Array> {
  let p = decoded.get(id)
  if (!p) {
    p = readAssetBase64(CLIPS[id].source).then(decodeWav)
    p.catch(() => decoded.delete(id))
    decoded.set(id, p)
  }
  return p
}

/** The clips joined by short pauses, then enough silence to close the last utterance. */
export async function buildSequence(clips: ClipId[]): Promise<Float32Array> {
  const pcm = await Promise.all(clips.map(loadClip))
  const pause = Math.round(PAUSE_S * RATE)
  const total = pcm.reduce((n, p) => n + p.length, 0) + pause * (pcm.length - 1) + TAIL_S * RATE
  const out = new Float32Array(total) // zero-filled, so the gaps are silence
  let at = 0
  pcm.forEach((p, i) => {
    out.set(p, at)
    at += p.length + (i < pcm.length - 1 ? pause : 0)
  })
  return out
}

// ─── Feeding ────────────────────────────────────────────────────────────────

export type AudioSink = (samples: ArrayBuffer, sampleRate: number) => void

interface Feed {
  /** true when every sample was delivered, false when cancelled. */
  done: Promise<boolean>
  cancel(): void
}

/**
 * Delivers `samples` at real-time pace, as a microphone would. Feeding faster
 * would work, but would make time-to-first-partial and endpointing meaningless.
 */
function feedRealtime(samples: Float32Array, sink: AudioSink, onProgress: (fedSeconds: number) => void): Feed {
  const t0 = Date.now()
  let sent = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let finished = false
  let settle!: (completed: boolean) => void
  let fail!: (e: unknown) => void
  const done = new Promise<boolean>((resolve, reject) => {
    settle = resolve
    fail = reject
  })

  const tick = () => {
    if (finished) return
    const due = Math.min(samples.length, Math.floor(((Date.now() - t0) / 1000) * RATE))
    const before = sent
    try {
      // Whole chunks only, apart from the remainder at the very end.
      while (due - sent >= CHUNK || (due === samples.length && sent < due)) {
        const end = Math.min(sent + CHUNK, due)
        sink(samples.slice(sent, end).buffer, RATE)
        sent = end
      }
    } catch (e) {
      finished = true
      fail(e)
      return
    }
    if (sent !== before) onProgress(sent / RATE)
    if (sent >= samples.length) {
      finished = true
      settle(true)
    } else {
      timer = setTimeout(tick, TICK_MS)
    }
  }
  timer = setTimeout(tick, TICK_MS)

  return {
    done,
    cancel: () => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      settle(false)
    },
  }
}

// ─── Hook ───────────────────────────────────────────────────────────────────

export interface TestFeedState {
  feeding: boolean
  fedSeconds: number
  totalSeconds: number
}

/**
 * Plays the selected test audio into a sink — `NitroSTT.feedAudio`,
 * `NitroVAD.processChunk` — and tracks progress. Cancelled on unmount.
 */
export function useTestFeed(scope: string) {
  const current = useRef<Feed | null>(null)
  /** Bumped by every cancel, so a clip that finishes loading after Stop isn't played. */
  const generation = useRef(0)
  const [state, setState] = useState<TestFeedState>({ feeding: false, fedSeconds: 0, totalSeconds: 0 })

  const cancel = useCallback(() => {
    generation.current += 1
    current.current?.cancel()
    current.current = null
    setState((st) => ({ ...st, feeding: false }))
  }, [])

  useEffect(() => cancel, [cancel])

  /**
   * Resolves once feeding has started. `clips` defaults to the selection in
   * settings.
   */
  const play = useCallback(
    async (sink: AudioSink, clips?: ClipId[]) => {
      cancel()
      const token = generation.current
      const selection = testAudioById(getSettings().testAudioId)
      const ids = clips ?? selection.clips
      const samples = await buildSequence(ids)
      if (token !== generation.current) return
      const totalSeconds = samples.length / RATE

      const feed = feedRealtime(samples, sink, (fedSeconds) =>
        setState((st) => (current.current === feed ? { ...st, fedSeconds } : st))
      )
      current.current = feed
      setState({ feeding: true, fedSeconds: 0, totalSeconds })
      log.event(scope, `feeding test audio: ${ids.join(' + ')} (${totalSeconds.toFixed(1)} s incl. silence)`)

      const finish = () => {
        if (current.current !== feed) return
        current.current = null
        setState((st) => ({ ...st, feeding: false }))
      }
      feed.done.then(
        (completed) => {
          finish()
          if (completed) log.event(scope, 'test audio finished')
        },
        (e) => {
          finish()
          log.error(scope, `test audio stopped: ${e instanceof Error ? e.message : String(e)}`)
        }
      )
    },
    [cancel, scope]
  )

  return { ...state, play, cancel }
}

/** "Playing test audio · 3.2 / 9.6 s" */
export const feedProgressLabel = (st: TestFeedState) =>
  `Playing test audio · ${st.fedSeconds.toFixed(1)} / ${st.totalSeconds.toFixed(1)} s`
