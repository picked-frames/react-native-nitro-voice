import { getColorsFromRootAndAccent, LightDirection, type ISoftTheme, SoftThemeSage } from 'react-native-soft-ui'
import type { TextStyle } from 'react-native'

const makeTheme = (name: string, root: string, accent: string): ISoftTheme => ({
  name,
  ...getColorsFromRootAndAccent(root, accent),
  lightFromDirection: LightDirection.TOP_LEFT,
  lightAngle: -20,
})

/**
 * soft-ui's Sage, and a dark version of it: the same green-grey, darker, with a
 * lighter green so the accent still stands out (5.3:1 against the background).
 */
export const themes = {
  light: SoftThemeSage,
  dark: makeTheme('Sage, dark', '#282c26', '#3fb27f'),
}

/** Space between the content and the edges of the screen. */
export const MARGIN = 16

export const type = {
  title: { fontSize: 28, lineHeight: 34, fontWeight: '600', letterSpacing: -0.4 },
  reply: { fontSize: 18, lineHeight: 27, fontWeight: '400' },
  body: { fontSize: 16, lineHeight: 23, fontWeight: '400' },
  label: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
} satisfies Record<string, TextStyle>
