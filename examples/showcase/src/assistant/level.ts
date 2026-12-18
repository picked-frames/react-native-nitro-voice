import { makeMutable, withTiming } from 'react-native-reanimated'

/** How loud the voice in play is, 0 to 1: yours while listening, the assistant's while it speaks. */
export const level = makeMutable(0)

const STEP_MS = 50
/** Speech sits between about -50 dB and -12 dB; map that range to 0..1. */
const QUIET_DB = -50
const RANGE_DB = 38

function loudness(samples: Float32Array, from = 0, to = samples.length): number {
  let sum = 0
  for (let i = from; i < to; i++) sum += samples[i] * samples[i]
  const db = 10 * Math.log10(sum / Math.max(1, to - from) + 1e-10)
  return Math.min(1, Math.max(0, (db - QUIET_DB) / RANGE_DB))
}

const show = (value: number) => {
  level.value = withTiming(value, { duration: STEP_MS * 1.5 })
}

export const showMicLevel = (samples: Float32Array) => show(loudness(samples))

/**
 * Follows audio the library is playing. A chunk arrives as soon as it has been
 * generated, usually well before it is heard, so levels queue up and are shown
 * at the speed of playback.
 */
let queue: number[] = []
let timer: ReturnType<typeof setInterval> | undefined

export function showPlaybackLevel(samples: Float32Array, sampleRate: number) {
  const step = Math.round((sampleRate * STEP_MS) / 1000)
  for (let i = 0; i < samples.length; i += step) queue.push(loudness(samples, i, Math.min(samples.length, i + step)))
  if (timer !== undefined) return
  const start = Date.now()
  let shown = 0
  timer = setInterval(() => {
    // Timers drift when JS is busy; catch up with the clock instead of falling behind.
    const due = Math.floor((Date.now() - start) / STEP_MS)
    while (shown < due && queue.length > 0) {
      const next = queue.shift()!
      shown++
      if (shown === due || queue.length === 0) show(next)
    }
    if (queue.length === 0) clearLevel()
  }, STEP_MS)
}

export function clearLevel() {
  clearInterval(timer)
  timer = undefined
  queue = []
  show(0)
}
