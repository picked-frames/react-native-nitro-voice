import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { numberArg, type Tool } from './tool'

const CHANNEL = 'timers'

// A timer that ends while the app is open still shows, and makes a sound.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

/** Asks for permission the first time a timer is set, not when the app opens. */
async function allowed(): Promise<boolean> {
  if ((await Notifications.getPermissionsAsync()).granted) return true
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Timers',
      importance: Notifications.AndroidImportance.HIGH,
    })
  }
  return (await Notifications.requestPermissionsAsync()).granted
}

/** "1 hour and 30 minutes", "45 seconds". */
export function duration(total: number): string {
  const parts = [
    [Math.floor(total / 3600), 'hour'],
    [Math.floor((total % 3600) / 60), 'minute'],
    [total % 60, 'second'],
  ] as const
  const words = parts.filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}${n === 1 ? '' : 's'}`)
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? '0 seconds')
}

/** A notification at the end, so the timer works with the app closed or the phone locked. */
export const timer: Tool = {
  name: 'set_timer',
  description: 'Sets a timer on this phone. It goes off with a notification and a sound, even if the app is closed.',
  topic:
    /\b(?:timers?|alarms?|remind(?:er)?|count ?down)\b|\b(?:in|after)\s+(?:\d+|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|sixty|ninety|half an?)\s+(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/i,
  inputSchema: {
    type: 'object',
    properties: {
      hours: { type: 'number', description: 'Hours, if any' },
      minutes: { type: 'number', description: 'Minutes, if any' },
      seconds: { type: 'number', description: 'Seconds, if any' },
      label: { type: 'string', description: 'What the timer is for, such as "pasta", if the user said' },
    },
  },
  async run(args) {
    const total = Math.round(
      (numberArg(args.hours) ?? 0) * 3600 + (numberArg(args.minutes) ?? 0) * 60 + (numberArg(args.seconds) ?? 0)
    )
    if (total < 1 || total > 24 * 3600) {
      return {
        result: 'No timer was set: a timer has to be between one second and 24 hours.',
        note: { icon: 'clock', text: 'No timer set' },
      }
    }
    if (!(await allowed())) {
      return {
        result:
          'No timer was set, because notifications are turned off for this app. They can be turned on in Settings.',
        note: { icon: 'clock', text: 'No timer set: notifications are off' },
      }
    }
    const label = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : undefined
    const length = duration(total)
    await Notifications.scheduleNotificationAsync({
      content: {
        title: label ? `${label[0].toUpperCase()}${label.slice(1)} timer` : 'Timer',
        body: `Your ${length} timer is done.`,
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: total,
        channelId: CHANNEL,
      },
    })
    const ends = new Date(Date.now() + total * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    return {
      result: `A ${length} timer${label ? ` for ${label}` : ''} is set. It ends at ${ends}.`,
      note: { icon: 'clock', text: `Timer${label ? `, ${label}` : ''}: ${length}, ends ${ends}` },
    }
  },
}
