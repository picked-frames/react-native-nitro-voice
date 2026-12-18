import { useSyncExternalStore } from 'react'

export type LogLevel = 'info' | 'warn' | 'error' | 'event'

export interface LogEntry {
  id: number
  at: number
  level: LogLevel
  scope: string
  message: string
}

const MAX = 500
let entries: LogEntry[] = []
let nextId = 1
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((l) => l())
}

/**
 * An in-app log. Having to keep Xcode or logcat open is most of what makes
 * iterating on a device unpleasant, and this app is the test suite.
 */
export const log = {
  push(level: LogLevel, scope: string, message: string) {
    entries = [{ id: nextId++, at: Date.now(), level, scope, message }, ...entries].slice(0, MAX)
    emit()
  },
  info: (scope: string, m: string) => log.push('info', scope, m),
  warn: (scope: string, m: string) => log.push('warn', scope, m),
  error: (scope: string, m: string) => log.push('error', scope, m),
  event: (scope: string, m: string) => log.push('event', scope, m),
  clear() {
    entries = []
    emit()
  },
  all: () => entries,
  asText: () =>
    [...entries]
      .reverse()
      .map((e) => `${new Date(e.at).toISOString()} [${e.level}] ${e.scope}: ${e.message}`)
      .join('\n'),
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useLog(scope?: string): LogEntry[] {
  const all = useSyncExternalStore(subscribe, () => entries)
  return scope ? all.filter((e) => e.scope === scope) : all
}
