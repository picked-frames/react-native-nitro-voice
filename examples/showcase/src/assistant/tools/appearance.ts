import { APPEARANCES, changeSettings, settings, type Appearance } from '../../settings'
import type { Tool } from './tool'

const ICONS = { System: 'smartphone', Light: 'sun', Dark: 'moon' } as const

export const appearance: Tool = {
  name: 'set_appearance',
  description: "Switches this app between dark mode, light mode, or following the phone's own setting.",
  topic: /\b(?:dark|light) mode\b/i,
  inputSchema: {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['dark', 'light', 'system'], description: 'dark, light, or system' },
    },
    required: ['mode'],
  },
  async run(args) {
    const asked = String(args.mode ?? '').toLowerCase()
    const mode = APPEARANCES.find((name) => name.toLowerCase() === asked)
    if (!mode)
      return { result: 'The mode must be dark, light or system.', note: note('System', 'Appearance unchanged') }
    const before = settings.get().appearance
    changeSettings({ appearance: mode })
    const what = mode === 'System' ? "following the phone's setting" : `${mode.toLowerCase()} mode`
    return {
      result: before === mode ? `The app was already in ${what}.` : `The app is now in ${what}.`,
      note: note(mode, `Appearance: ${mode === 'System' ? 'same as the phone' : mode}`),
    }
  },
}

const note = (mode: Appearance, text: string) => ({ icon: ICONS[mode], text })
