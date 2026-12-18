export function bytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let i = 0
  let v = n
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v < 10 && i > 0 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
}

export function ms(n: number | undefined | null): string {
  if (n == null || !Number.isFinite(n)) return '—'
  if (n < 1000) return `${Math.round(n)} ms`
  return `${(n / 1000).toFixed(2)} s`
}

/** Real-time factor: processing time over audio duration. Lower is faster. */
export function rtf(processingMs: number, audioSeconds: number): string {
  if (!audioSeconds) return '—'
  return (processingMs / 1000 / audioSeconds).toFixed(3)
}

export function pct(n: number): string {
  return `${Math.round(n * 100)}%`
}
