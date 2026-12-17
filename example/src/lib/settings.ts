import RNFS from 'react-native-fs'
import { useSyncExternalStore } from 'react'
import { log } from './log'

/**
 * Persisted UI state. Backed by a JSON file rather than AsyncStorage so the
 * example adds no native dependency for something this small.
 *
 * Re-picking a 100 MB model after every reload is the single most annoying part
 * of manual testing, so this matters more than it looks.
 */
const FILE = `${RNFS.DocumentDirectoryPath}/nitro-voice-example-settings.json`

export interface Settings {
  sttStreamingModelId?: string
  sttOfflineModelId?: string
  ttsModelId?: string
  vadModelId?: string
  llmModelId?: string
  provider: 'cpu' | 'coreml' | 'xnnpack'
  numThreads: number
  vadThreshold: number
  vadMinSilence: number
  ttsSpeed: number
  ttsPlayback: boolean
  /** Feed a bundled WAV instead of the microphone — repeatable manual tests. */
  useTestAudio: boolean
  testAudioId?: string
  diagnosticsOpen: boolean
}

const DEFAULTS: Settings = {
  provider: 'cpu',
  numThreads: 2,
  vadThreshold: 0.5,
  vadMinSilence: 0.5,
  ttsSpeed: 1.0,
  ttsPlayback: true,
  useTestAudio: false,
  diagnosticsOpen: false,
}

let current: Settings = { ...DEFAULTS }
let loaded = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export async function loadSettings(): Promise<void> {
  try {
    if (await RNFS.exists(FILE)) {
      const raw = await RNFS.readFile(FILE, 'utf8')
      current = { ...DEFAULTS, ...JSON.parse(raw) }
    }
  } catch (e) {
    log.warn('settings', `could not load: ${String(e)}`)
  } finally {
    loaded = true
    emit()
  }
}

let writeTimer: ReturnType<typeof setTimeout> | undefined
function persist() {
  if (writeTimer) clearTimeout(writeTimer)
  writeTimer = setTimeout(() => {
    RNFS.writeFile(FILE, JSON.stringify(current, null, 2), 'utf8').catch((e) =>
      log.warn('settings', `could not save: ${String(e)}`)
    )
  }, 300)
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  current = { ...current, [key]: value }
  emit()
  persist()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, () => current)
}

export const settingsLoaded = () => loaded
export const getSettings = () => current
