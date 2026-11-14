/**
 * A deliberately instrument-panel look: dark, high contrast, one accent, and
 * monospaced numerals everywhere a measurement appears. The app is half demo and
 * half test rig, so readouts should feel like readouts.
 */
import { Platform } from 'react-native'

export const c = {
  bg: '#0B0E13',
  surface: '#121722',
  surfaceAlt: '#1A2130',
  border: '#232C3D',
  borderBright: '#33405A',

  text: '#E6ECF7',
  textDim: '#8A97AD',
  textFaint: '#5B6779',

  accent: '#5EE6C5',
  accentDim: '#2A6B5D',
  warn: '#F2C14E',
  danger: '#F2685E',
  ok: '#5EE6C5',
  speech: '#5EA9F2',
} as const

export const s = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const

export const radius = {
  sm: 6,
  md: 10,
  lg: 14,
} as const

export const mono = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
}) as string

export const type = {
  title: { fontSize: 22, fontWeight: '700' as const, color: c.text, letterSpacing: -0.3 },
  heading: { fontSize: 15, fontWeight: '700' as const, color: c.text },
  body: { fontSize: 14, color: c.text },
  dim: { fontSize: 13, color: c.textDim },
  faint: { fontSize: 12, color: c.textFaint },
  label: {
    fontSize: 11,
    fontWeight: '700' as const,
    color: c.textFaint,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
  metric: { fontFamily: mono, fontSize: 13, color: c.text },
  metricBig: { fontFamily: mono, fontSize: 20, color: c.accent },
}
