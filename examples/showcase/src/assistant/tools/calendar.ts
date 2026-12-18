import * as Calendar from 'expo-calendar'
import { resolveDay } from './days'
import { numberArg, type Tool } from './tool'

const dayName = (date: Date) => date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })
const shortDay = (date: Date) => date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
const time = (date: Date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** Reads the phone's calendars. It only reads: nothing is added or changed. */
export const calendar: Tool = {
  name: 'read_calendar',
  description: "Reads the events in this phone's calendar for a day, or for several days from it.",
  topic:
    /\b(?:calendar|schedule[sd]?|agenda|meetings?|appointments?|events?|booked|my plans|my (?:day|week|weekend|morning|afternoon|evening)|what[’']?s on|what is on|am i (?:free|busy)|do i have (?:anything|something|any))\b/i,
  inputSchema: {
    type: 'object',
    properties: {
      day: {
        type: 'string',
        description: 'today, tomorrow, a weekday such as friday or next monday, or a date as YYYY-MM-DD',
      },
      days: { type: 'number', description: 'How many days to read, from 1 to 14. Use 7 for a week.' },
    },
    required: ['day'],
  },
  async run(args) {
    const first = resolveDay(String(args.day ?? 'today'))
    if (!first) {
      return {
        result: `I can't tell which day "${args.day}" is. Use today, tomorrow, a weekday or YYYY-MM-DD.`,
        note: { icon: 'calendar', text: "Couldn't read the calendar" },
      }
    }
    const count = Math.min(14, Math.max(1, Math.round(numberArg(args.days) ?? 1)))
    const end = new Date(first.getFullYear(), first.getMonth(), first.getDate() + count)
    const range = count === 1 ? shortDay(first) : `${shortDay(first)} to ${shortDay(new Date(end.getTime() - 1))}`

    const permission = await Calendar.getCalendarPermissions()
    if (!permission.granted && !(await Calendar.requestCalendarPermissions()).granted) {
      return {
        result: 'The calendar could not be read, because this app is not allowed to. It can be allowed in Settings.',
        note: { icon: 'calendar', text: "Couldn't read the calendar: not allowed" },
      }
    }
    const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT)
    const events = (await Calendar.listEvents(calendars, first, end))
      .map((e) => ({ ...e, start: new Date(e.startDate ?? first), stop: new Date(e.endDate ?? first) }))
      .sort((a, b) => a.start.getTime() - b.start.getTime())

    const days = new Map<string, string[]>()
    for (const e of events) {
      const key = dayName(e.start)
      const when = e.allDay ? 'all day' : `${time(e.start)} to ${time(e.stop)}`
      days.set(key, [
        ...(days.get(key) ?? []),
        `${when}, ${e.title || 'untitled'}${e.location ? ` at ${e.location}` : ''}`,
      ])
    }
    const result = events.length
      ? [...days].map(([day, list]) => `${day}: ${list.join('; ')}.`).join('\n')
      : `Nothing in the calendar ${count === 1 ? `on ${dayName(first)}` : `from ${dayName(first)} for ${count} days`}.`
    const found = events.length === 0 ? 'no events' : events.length === 1 ? '1 event' : `${events.length} events`
    return { result, note: { icon: 'calendar', text: `Calendar, ${range}: ${found}` } }
  },
}
