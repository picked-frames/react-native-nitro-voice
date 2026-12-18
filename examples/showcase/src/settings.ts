import { File, Paths } from 'expo-file-system'
import { createStore } from './store'

/**
 * Eight of Kokoro's voices: women, then men, British first. Each has its
 * speaker id in Kokoro v1.0 and the accent of the lexicon it reads.
 */
export const VOICES = {
  Emma: { speakerId: 21, accent: 'gb' },
  Heart: { speakerId: 3, accent: 'us' },
  Bella: { speakerId: 2, accent: 'us' },
  Nicole: { speakerId: 6, accent: 'us' },
  George: { speakerId: 26, accent: 'gb' },
  Michael: { speakerId: 16, accent: 'us' },
  Fenrir: { speakerId: 14, accent: 'us' },
  Puck: { speakerId: 18, accent: 'us' },
} as const
export type Voice = keyof typeof VOICES
export type Accent = (typeof VOICES)[Voice]['accent']

export const SPEEDS = { Slow: 0.85, Normal: 1, Fast: 1.2 } as const
export type Speed = keyof typeof SPEEDS

export const APPEARANCES = ['System', 'Light', 'Dark'] as const
export type Appearance = (typeof APPEARANCES)[number]

export interface Settings {
  voice: Voice
  speed: Speed
  /** Whether replies to typed messages are read aloud too. In voice mode they always are. */
  readAloud: boolean
  appearance: Appearance
}

const defaults: Settings = { voice: 'Emma', speed: 'Fast', readAloud: true, appearance: 'System' }

const file = new File(Paths.document, 'settings.json')

/** What the user chose, without anything this version of the app doesn't know. */
function saved(): Partial<Settings> {
  try {
    const { voice, speed, readAloud, appearance } = JSON.parse(file.textSync()) as Partial<Settings>
    return {
      ...(voice && voice in VOICES && { voice }),
      ...(speed && speed in SPEEDS && { speed }),
      ...(typeof readAloud === 'boolean' && { readAloud }),
      ...(appearance && APPEARANCES.includes(appearance) && { appearance }),
    }
  } catch {
    // Nothing saved yet.
    return {}
  }
}

// Only what the user chose is saved, so a new default still reaches anyone who never changed it.
let chosen = saved()

export const settings = createStore<Settings>({ ...defaults, ...chosen })

export function changeSettings(change: Partial<Settings>): void {
  settings.set(change)
  chosen = { ...chosen, ...change }
  try {
    file.write(JSON.stringify(chosen))
  } catch (e) {
    // The change still holds until the app is closed.
    console.warn(`[settings] ${e instanceof Error ? e.message : String(e)}`)
  }
}
