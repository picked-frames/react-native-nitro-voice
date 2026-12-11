/**
 * Plain and native on purpose: iOS's own system colours (the grouped-list
 * palette from Settings), following the device's light/dark setting. The app is
 * a sample and a test rig, so it should look like a platform app and stay out of
 * the way of the library it demonstrates.
 *
 * Android gets the same neutral palette. Colours come from a hook rather than a
 * module constant so they update when the system appearance changes.
 */
import { useMemo } from 'react'
import { Platform, useColorScheme, type TextStyle } from 'react-native'

export type Colors = {
  /** Screen background (systemGroupedBackground). */
  bg: string
  /** Grouped cell background (secondarySystemGroupedBackground). */
  surface: string
  /** Controls and wells inside a cell (tertiarySystemFill). */
  fill: string
  /** Hairline separators. */
  border: string
  text: string
  textDim: string
  textFaint: string
  /** The system tint. */
  accent: string
  warn: string
  danger: string
  ok: string
  /** Speech detected / listening. */
  speech: string
}

// Values are UIKit's dynamic system colours, resolved for each appearance.
const light: Colors = {
  bg: '#F2F2F7',
  surface: '#FFFFFF',
  fill: '#7676801F',
  border: '#3C3C434A',
  text: '#000000',
  textDim: '#3C3C4399',
  textFaint: '#3C3C434D',
  accent: '#007AFF',
  warn: '#FF9500',
  danger: '#FF3B30',
  ok: '#34C759',
  speech: '#34C759',
}

const dark: Colors = {
  bg: '#000000',
  surface: '#1C1C1E',
  fill: '#7676803D',
  border: '#54545899',
  text: '#FFFFFF',
  textDim: '#EBEBF599',
  textFaint: '#EBEBF54D',
  accent: '#0A84FF',
  warn: '#FF9F0A',
  danger: '#FF453A',
  ok: '#30D158',
  speech: '#30D158',
}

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
  lg: 12,
} as const

/** Kept for the log console only; readouts use tabular system figures. */
export const mono = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
}) as string

function typography(c: Colors) {
  return {
    /** A screen's title, at the size of the platform's large title. */
    largeTitle: { fontSize: Platform.OS === 'ios' ? 34 : 30, fontWeight: '700', color: c.text } as TextStyle,
    /** The navigation bar's own title, matched so a custom one looks native. */
    barTitle: Platform.select<TextStyle>({
      ios: { fontSize: 17, fontWeight: '600', color: c.text },
      default: { fontSize: 20, fontWeight: '500', color: c.text },
    }),
    title: { fontSize: 22, fontWeight: '600', color: c.text } as TextStyle,
    heading: { fontSize: 17, fontWeight: '600', color: c.text } as TextStyle,
    body: { fontSize: 17, color: c.text } as TextStyle,
    dim: { fontSize: 15, color: c.textDim } as TextStyle,
    faint: { fontSize: 13, color: c.textDim } as TextStyle,
    /** A caption above a group of content inside a cell. */
    label: { fontSize: 13, color: c.textDim } as TextStyle,
    metric: { fontSize: 17, color: c.textDim, fontVariant: ['tabular-nums'] } as TextStyle,
    metricBig: { fontSize: 34, fontWeight: '300', color: c.text, fontVariant: ['tabular-nums'] } as TextStyle,
  }
}

export type Typography = ReturnType<typeof typography>

export type AppTheme = { dark: boolean; c: Colors; type: Typography }

const lightTheme: AppTheme = { dark: false, c: light, type: typography(light) }
const darkTheme: AppTheme = { dark: true, c: dark, type: typography(dark) }

/** Colours and type for the current system appearance. */
export function useAppTheme(): AppTheme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme
}

/**
 * Theme-aware StyleSheets: `const useSt = makeStyles((c) => StyleSheet.create({…}))`
 * at module scope, then `const st = useSt()` inside the component.
 */
export function makeStyles<T>(factory: (c: Colors) => T): () => T {
  const cache = new Map<Colors, T>()
  return function useStyles() {
    const { c } = useAppTheme()
    return useMemo(() => {
      let styles = cache.get(c)
      if (!styles) {
        styles = factory(c)
        cache.set(c, styles)
      }
      return styles
    }, [c])
  }
}
