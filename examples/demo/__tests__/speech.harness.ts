import { Platform } from 'react-native'
import RNFS from 'react-native-fs'
import { afterEach, describe, expect, it } from 'react-native-harness'
import { NitroSTT, NitroTTS, NitroVAD, type VADConfig } from 'react-native-nitro-voice'
import { buildSequence, clipTranscript } from '../src/lib/testAudio'

// ─── Models ─────────────────────────────────────────────────────────────────

/** Served by harness/test-models.mjs. The Android emulator sees the host as 10.0.2.2. */
const MODEL_SERVER = `http://${Platform.OS === 'android' ? '10.0.2.2' : 'localhost'}:8790`

/** Copies a model onto the device, unless an earlier run already did, and returns its directory. */
async function installModel(id: string): Promise<string> {
  const dir = `${RNFS.CachesDirectoryPath}/test-models/${id}`
  await RNFS.mkdir(dir)
  const res = await fetch(`${MODEL_SERVER}/${id}`)
  if (!res.ok) throw new Error(`No test model called ${id}`)
  for (const { name, size } of (await res.json()) as { name: string; size: number }[]) {
    const file = `${dir}/${name}`
    if ((await RNFS.exists(file)) && Number((await RNFS.stat(file)).size) === size) continue
    const { statusCode } = await RNFS.downloadFile({ fromUrl: `${MODEL_SERVER}/${id}/${name}`, toFile: file }).promise
    if (statusCode !== 200) throw new Error(`HTTP ${statusCode} for ${id}/${name}`)
  }
  return dir
}

const sileroVad = async (): Promise<VADConfig> => ({ modelPath: `${await installModel('silero-vad')}/silero_vad.onnx` })

// ─── Audio and text ─────────────────────────────────────────────────────────

const RATE = 16000
const FIRST = clipTranscript('nightfall')
const SECOND = clipTranscript('scarlet')

/** Both recordings with a pause between them, and enough silence after to end the second. */
const twoUtterances = () => buildSequence(['nightfall', 'scarlet'])

/** Feeds audio in 100 ms pieces, as fast as the library takes it: endpointing counts samples, not time. */
function feed(samples: Float32Array, rate: number, sink: (chunk: ArrayBuffer) => void) {
  const step = rate / 10
  for (let i = 0; i < samples.length; i += step) sink(samples.slice(i, i + step).buffer)
}

async function until(condition: () => boolean, what: string, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z' ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

/** Word error rate: edits needed to turn `actual` into `expected`, per expected word. */
function wordErrorRate(actual: string, expected: string): number {
  const a = words(actual)
  const e = words(expected)
  let row = e.map((_, i) => i + 1)
  a.forEach((word, i) => {
    let diagonal = i
    let left = i + 1
    row = row.map((above, j) => {
      const cost = Math.min(above + 1, left + 1, diagonal + (word === e[j] ? 0 : 1))
      diagonal = above
      left = cost
      return cost
    })
  })
  return (row[e.length - 1] ?? 0) / e.length
}

// ─── Tests ──────────────────────────────────────────────────────────────────

/** Engines opened by a test, so that a failing one doesn't leak into the next. */
const open: { destroy(): unknown }[] = []
const track = <T extends { destroy(): unknown }>(engine: T): T => {
  open.push(engine)
  return engine
}

afterEach(async () => {
  for (const engine of open.splice(0)) await engine.destroy()
})

describe('voice activity detection', () => {
  it('finds both utterances and their lengths', async () => {
    const vad = track(await NitroVAD.create(await sileroVad()))
    expect(vad.windowSize).toBe(512)

    let starts = 0
    const seconds: number[] = []
    vad.start({
      onSpeechStart: () => (starts += 1),
      onSpeechEnd: (audio) => seconds.push(audio.byteLength / 4 / RATE),
    })
    feed(await twoUtterances(), RATE, (chunk) => vad.processChunk(chunk))
    await until(() => seconds.length >= 2, 'two segments')

    expect(starts).toBe(2)
    expect(seconds.length).toBe(2)
    expect(Math.abs(seconds[0]! - 5.86)).toBeLessThan(0.3)
    expect(Math.abs(seconds[1]! - 16.74)).toBeLessThan(0.3)
  })
})

describe('speech to text', () => {
  it('transcribes as it listens, splitting at the pause', async () => {
    const modelDir = await installModel('zipformer-streaming')
    const stt = track(await NitroSTT.create({ modelDir, type: 'transducer' }))
    const partials: string[] = []
    const finals: string[] = []
    await stt.startStreaming({ onPartial: (t) => partials.push(t), onFinal: (t) => finals.push(t) }, { mic: false })
    feed(await twoUtterances(), RATE, (chunk) => stt.feedAudio(chunk, RATE))
    await until(() => finals.length >= 2, 'two final results')

    expect(partials.length).toBeGreaterThan(5)
    expect(finals.length).toBe(2)
    // This small model misses the first words and mishears the last, in
    // sherpa-onnx's own runtime too. What matters is that we get the same.
    const upstream = 'the yellow lamps would light up here and there the squalid quarter of the brafflels'
    expect(wordErrorRate(finals[0]!, upstream)).toBeLessThan(0.15)
    expect(wordErrorRate(finals[1]!, SECOND)).toBeLessThan(0.15)
  })

  it('transcribes each utterance after the pause', async () => {
    const modelDir = await installModel('whisper-tiny-en')
    const stt = track(await NitroSTT.create({ modelDir, type: 'whisper', language: 'en' }))
    const transcripts: string[] = []
    await stt.startVADGated(await sileroVad(), { onTranscript: (t) => transcripts.push(t) }, { mic: false })
    feed(await twoUtterances(), RATE, (chunk) => stt.feedAudio(chunk, RATE))
    await until(() => transcripts.length >= 2, 'two transcripts')

    expect(transcripts.length).toBe(2)
    expect(wordErrorRate(transcripts[0]!, FIRST)).toBeLessThan(0.15)
    expect(wordErrorRate(transcripts[1]!, SECOND)).toBeLessThan(0.15)
  })

  it('says what is wrong with a directory that has no model in it', async () => {
    const modelDir = `${RNFS.CachesDirectoryPath}/no-model-here`
    const stt = NitroSTT.create({ modelDir, type: 'transducer' }).then(async (engine) => {
      await track(engine).startStreaming({ onPartial: () => {}, onFinal: () => {} }, { mic: false })
    })
    await expect(stt).rejects.toThrow(/no-model-here/)
  })
})

describe('text to speech', () => {
  const SENTENCE = 'The old river runs past the farm and the little stone church.'

  it('says the words it was given', async () => {
    const tts = track(
      await NitroTTS.create({ modelDir: await installModel('kitten-nano-en'), type: 'kitten', playback: false })
    )
    const chunks: Float32Array[] = []
    const events: string[] = []
    let rate = 0
    await tts.speak(SENTENCE, {
      onAudioChunk: (samples, sampleRate) => {
        chunks.push(new Float32Array(samples))
        rate = sampleRate
      },
      onGenerated: () => events.push('generated'),
      onDone: () => events.push('done'),
    })
    await until(() => events.includes('done'), 'onDone')

    expect(events).toEqual(['generated', 'done'])
    expect(rate).toBe(tts.sampleRate)

    // Transcribing the result also takes the 24 kHz audio through the library's resampler.
    const stt = track(
      await NitroSTT.create({ modelDir: await installModel('whisper-tiny-en'), type: 'whisper', language: 'en' })
    )
    const transcripts: string[] = []
    await stt.startVADGated(
      { ...(await sileroVad()), minSilenceDuration: 1 },
      { onTranscript: (t) => transcripts.push(t) },
      { mic: false }
    )
    for (const chunk of [...chunks, new Float32Array(rate * 3)]) feed(chunk, rate, (c) => stt.feedAudio(c, rate))
    await until(() => transcripts.length >= 1, 'a transcript')

    // Twice the words would mean the audio was delivered twice.
    expect(wordErrorRate(transcripts.join(' '), SENTENCE)).toBeLessThan(0.3)
  })

  it('speaks more than the model takes at once, piece by piece', async () => {
    const tts = track(
      await NitroTTS.create({ modelDir: await installModel('kitten-nano-en'), type: 'kitten', playback: false })
    )
    const seconds = async (text: string) => {
      const chunks: number[] = []
      await tts.speakUntilDone(text, {
        onAudioChunk: (samples) => chunks.push(samples.byteLength / 4 / tts.sampleRate),
      })
      return chunks
    }
    const one = (await seconds(SENTENCE))[0]!
    // About 1200 sounds. The model takes 512, and going over used to crash the app.
    const many = await seconds(Array(20).fill(SENTENCE).join(' '))
    expect(many.length).toBe(20)
    expect(Math.abs(many.reduce((a, b) => a + b) / (one * 20) - 1)).toBeLessThan(0.1)
  })

  it('speaks two languages and reads numbers out', async () => {
    const modelDir = await installModel('kokoro-multi-lang')
    const lexicon = 'lexicon-us-en.txt,lexicon-zh.txt'
    /** How long `text` takes to say, in seconds. */
    const spoken = async (text: string, ruleFsts?: string) => {
      const tts = track(
        await NitroTTS.create({ modelDir, type: 'kokoro', playback: false, files: { lexicon, ruleFsts } })
      )
      let bytes = 0
      await tts.speakUntilDone(text, { onAudioChunk: (samples) => (bytes += samples.byteLength) })
      return bytes / 4 / tts.sampleRate
    }

    expect(await spoken('你好 and welcome to the farm.')).toBeGreaterThan(1.5)

    // "I have 123 books, the price is 45 yuan." Without the rules, the digits are skipped.
    const text = '我有123本书，价格是45元。'
    const rules = 'phone-zh.fst,date-zh.fst,number-zh.fst'
    expect(await spoken(text, rules)).toBeGreaterThan((await spoken(text)) * 1.3)
  })

  it('plays to the end before reporting that it is done', async () => {
    const tts = track(await NitroTTS.create({ modelDir: await installModel('kitten-nano-en'), type: 'kitten' }))
    let seconds = 0
    let generatedAt = 0
    await tts.speakUntilDone(SENTENCE, {
      onAudioChunk: (samples, sampleRate) => (seconds += samples.byteLength / 4 / sampleRate),
      onGenerated: () => (generatedAt = Date.now()),
    })
    const playedFor = (Date.now() - generatedAt) / 1000

    expect(seconds).toBeGreaterThan(2)
    expect(playedFor).toBeGreaterThan(seconds * 0.8)
  })

  it('stops waiting when it is interrupted', async () => {
    const tts = track(await NitroTTS.create({ modelDir: await installModel('kitten-nano-en'), type: 'kitten' }))
    let ended = false
    let finished = false
    void tts.speakUntilDone(SENTENCE, { onDone: () => (finished = true) }).then(() => (ended = true))
    // Long enough to be in the middle of the sentence.
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(ended).toBe(false)

    await tts.stop()
    await until(() => ended, 'speakUntilDone to end', 2000)
    expect(finished).toBe(false)

    // It can still speak afterwards.
    await tts.speakUntilDone('Hello.', { onDone: () => (finished = true) })
    expect(finished).toBe(true)
  })
})
