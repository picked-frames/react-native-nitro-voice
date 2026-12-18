const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

/**
 * The day a small model means. It handles "Friday" far better than working
 * out Friday's date, so both are accepted.
 */
export function resolveDay(day: string, today = new Date()): Date | undefined {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const plus = (n: number) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + n)
  const text = day.trim().toLowerCase()
  if (!text || text === 'today' || text === 'tonight') return start
  if (text === 'tomorrow') return plus(1)
  if (text === 'yesterday') return plus(-1)

  const named = text.match(/^(?:(this|next|on)\s+)?(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?$/)
  if (named) {
    const weekday = WEEKDAYS.findIndex((w) => w.startsWith(named[2].slice(0, 3)))
    const ahead = (weekday - start.getDay() + 7) % 7
    return plus(ahead === 0 && named[1] === 'next' ? 7 : ahead)
  }

  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (iso) {
    const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
    return date.getMonth() === Number(iso[2]) - 1 ? date : undefined
  }
  return undefined
}
