import { PermissionsAndroid, Platform } from 'react-native'
import { NitroAudio, NitroSTT, NitroTTS } from 'react-native-nitro-voice'
import { createStore } from '../store'
import { MODELS } from '../models/catalog'
import { modelPath } from '../models/download'
import { extraLexicon } from '../models/lexicons'
import { changeSettings, settings, SPEEDS, VOICES, type Settings } from '../settings'
import { Llm, type ChatMessage } from './llm'
import type { ToolNote } from './tools'
import { clearLevel, showMicLevel } from './level'
import { Speaker } from './speaker'

/** `tools` lists what the assistant did with its tools while writing the reply. */
export type Message = ChatMessage & { id: string; tools?: ToolNote[] }
export type Phase = 'idle' | 'starting' | 'listening' | 'thinking' | 'speaking'
export type Problem = { text: string; openSettings?: boolean }

export interface AssistantState {
  /** The LLM and the voice are loaded. */
  ready: boolean
  phase: Phase
  /** Hands-free: listen, reply, listen again. */
  voiceMode: boolean
  messages: Message[]
  problem?: Problem
}

/** Stop listening when nobody has said anything for this long. */
const IDLE_MS = 60_000
/** A microphone the app may not use delivers pure silence on iOS instead of an error. */
const SILENT_MIC_MS = 2_500

const store = createStore<AssistantState>({
  ready: false,
  phase: 'idle',
  voiceMode: false,
  messages: [],
})
export const assistantStore = store

let llm: Llm | undefined
let tts: NitroTTS | undefined
let stt: NitroSTT | undefined
let mic: NitroAudio | undefined
let speaker: Speaker | undefined

/** Goes up whenever something new takes over, so whatever was running can tell it is out of date. */
let turn = 0
/** The same for voice samples in the settings. */
let sample = 0
let nextId = 0

const fail = (e: unknown) => {
  const text = e instanceof Error ? e.message : String(e)
  console.warn(`[assistant] ${text}`)
  store.set({ problem: { text } })
}

// ─── Loading ────────────────────────────────────────────────────────────────

let loading: Promise<void> | undefined

/** Loads the LLM and the voice. Speech recognition waits until it's first needed. */
export function load(): Promise<void> {
  loading ??= (async () => {
    await loadVoice()
    llm ??= await Llm.load(modelPath(MODELS.llm, 'model.gguf'))
    store.set({ ready: true, problem: undefined })
  })().catch((e) => {
    loading = undefined
    fail(e)
  })
  return loading
}

/** The settings the voice in `tts` was loaded with. */
let loadedVoice = ''
let voiceLoads: Promise<void> = Promise.resolve()

/**
 * Makes `tts` match the settings. An engine keeps the voice and speed it was
 * created with, so changing them means a new one: after the old one is gone, to
 * never hold two, and one change at a time.
 */
function loadVoice(): Promise<void> {
  voiceLoads = voiceLoads
    // The call that failed has reported it.
    .catch(() => {})
    .then(async () => {
      const { voice, speed } = settings.get()
      const wanted = `${voice}, ${speed}`
      if (tts && loadedVoice === wanted) return
      const old = tts
      tts = undefined
      await old?.destroy()
      const { speakerId, accent } = VOICES[voice]
      tts = await NitroTTS.create({
        modelDir: modelPath(MODELS.tts),
        type: 'kokoro',
        speakerId,
        speed: SPEEDS[speed],
        files: { lexicon: `lexicon-${accent}-en.txt,${await extraLexicon(accent)}` },
      })
      loadedVoice = wanted
    })
  return voiceLoads
}

async function loadHearing(): Promise<void> {
  mic ??= await NitroAudio.create()
  if (stt) return
  const recogniser = await NitroSTT.create({ modelDir: modelPath(MODELS.stt), type: 'nemo_transducer' })
  await recogniser.startVADGated(
    { modelPath: modelPath(MODELS.vad, 'silero_vad.onnx'), minSilenceDuration: 0.6 },
    { onTranscript: heard },
    // The app runs the microphone itself, to show how loud you are.
    { mic: false }
  )
  stt = recogniser
}

// ─── Listening ──────────────────────────────────────────────────────────────

let idleTimer: ReturnType<typeof setTimeout> | undefined

async function openMic(mine: number): Promise<void> {
  if (!stt || !mic) return
  store.set({ phase: 'listening' })

  const opened = Date.now()
  let silent = true
  await mic.start({
    onFrame: (samples, rate) => {
      if (turn !== mine) return
      stt?.feedAudio(samples, rate)
      const pcm = new Float32Array(samples)
      showMicLevel(pcm)
      if (!silent) return
      silent = pcm.every((s) => s === 0)
      if (silent && Date.now() - opened > SILENT_MIC_MS) {
        void endVoice()
        store.set({ problem: { text: 'The microphone is off for this app.', openSettings: true } })
      }
    },
  })
  // Taken over while the microphone was starting.
  if (turn !== mine) return closeMic()

  clearTimeout(idleTimer)
  idleTimer = setTimeout(() => void endVoice(), IDLE_MS)
}

function closeMic() {
  clearTimeout(idleTimer)
  if (!mic) return
  mic.stop()
  clearLevel()
  // Speech that was cut off would otherwise be glued to the next thing you say.
  // A second of silence ends it, and `heard` ignores what comes out.
  stt?.feedAudio(new Float32Array(16_000).buffer, 16_000)
}

function heard(text: string) {
  if (store.get().phase !== 'listening') return
  if (text.trim()) void respond(text.trim())
}

// ─── Replying ───────────────────────────────────────────────────────────────

/**
 * Nothing cancels echo, so the microphone stays closed until the reply has been
 * heard to the end. Left open, the assistant would hear and answer itself.
 */
async function respond(text: string): Promise<void> {
  const mine = ++turn
  const current = () => turn === mine
  closeMic()

  const question: Message = { id: `${nextId++}`, role: 'user', text }
  const answer: Message = { id: `${nextId++}`, role: 'assistant', text: '' }
  store.set({ messages: [...store.get().messages, question], phase: 'thinking', problem: undefined })

  try {
    await quiet()
    await load()
    await loadVoice()
    if (!current() || !llm || !tts) return

    const conversation = store.get().messages
    const tools: ToolNote[] = []
    const write = (reply: string) =>
      store.set({
        messages: [...conversation, { ...answer, text: reply, tools: tools.length ? [...tools] : undefined }],
      })
    const voice =
      store.get().voiceMode || settings.get().readAloud
        ? new Speaker(tts, () => current() && store.set({ phase: 'speaking' }))
        : undefined
    speaker = voice

    let soFar = ''
    const reply = await llm.reply(
      conversation,
      (text) => {
        if (!current()) return
        soFar = text
        write(text)
        voice?.write(text)
      },
      (note) => {
        if (!current()) return
        tools.push(note)
        write(soFar)
      }
    )
    if (!current()) return
    write(reply)
    await voice?.finish(reply)
  } catch (e) {
    if (!current()) return
    fail(e)
    await quiet().catch(() => {})
  }
  if (current()) await next(mine)
}

/** Your turn again: listen in voice mode, otherwise wait. */
async function next(mine: number): Promise<void> {
  if (!store.get().voiceMode) return store.set({ phase: 'idle' })
  try {
    await openMic(mine)
  } catch (e) {
    await endVoice()
    fail(e)
  }
}

/** Ends whatever is being written or said. */
async function quiet(): Promise<void> {
  await Promise.all([llm?.stop(), hush()])
}

// ─── What the screen calls ──────────────────────────────────────────────────

export function send(text: string): void {
  if (text.trim()) void respond(text.trim())
}

/** Cuts a reply short: in voice mode it's your turn again, otherwise it just stops. */
export async function interrupt(): Promise<void> {
  const mine = ++turn
  await quiet()
  if (turn === mine) await next(mine)
}

export async function startVoice(): Promise<void> {
  const mine = ++turn
  store.set({ voiceMode: true, phase: 'starting', problem: undefined })
  try {
    await quiet()
    if (Platform.OS === 'android') {
      const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)
      if (answer !== PermissionsAndroid.RESULTS.GRANTED) {
        store.set({
          voiceMode: false,
          phase: 'idle',
          problem: { text: 'The microphone is off for this app.', openSettings: true },
        })
        return
      }
    }
    await load()
    await loadHearing()
  } catch (e) {
    if (turn === mine) store.set({ voiceMode: false, phase: 'idle' })
    return fail(e)
  }
  if (turn === mine) await next(mine)
}

export async function endVoice(): Promise<void> {
  turn++
  closeMic()
  store.set({ voiceMode: false, phase: 'idle' })
  await quiet()
}

export async function clear(): Promise<void> {
  const mine = ++turn
  closeMic()
  store.set({ messages: [], problem: undefined })
  await quiet()
  if (turn === mine) await next(mine)
}

/** Stops the voice. A reply that is still being written carries on in silence. */
export async function hush(): Promise<void> {
  sample++
  const talking = speaker
  speaker = undefined
  await (talking ? talking.stop() : tts?.stop())
}

/** Switches to another voice or speed, and says something with it. */
export async function changeVoice(change: Partial<Pick<Settings, 'voice' | 'speed'>>): Promise<void> {
  changeSettings(change)
  try {
    await hush()
    const mine = sample
    await loadVoice()
    if (sample === mine) await tts?.speak(`Hi, I'm ${settings.get().voice}. This is how I sound.`)
  } catch (e) {
    fail(e)
  }
}

export function setReadAloud(readAloud: boolean): void {
  changeSettings({ readAloud })
  if (!readAloud) void hush()
}

export const dismissProblem = () => store.set({ problem: undefined })
