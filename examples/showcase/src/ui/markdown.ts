import { Platform } from 'react-native'
import type { MarkdownStyle } from 'react-native-enriched-markdown'
import type { ISoftTheme } from 'react-native-soft-ui'
import { type } from './theme'

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' })

/**
 * Code colours for each mode. Each clears 4.5:1 against the code block, which
 * is the theme's shadow colour: a step darker than the surface it sits on.
 */
const SYNTAX = {
  light: {
    keyword: '#156b45',
    string: '#8a4a12',
    number: '#9b2f3a',
    constant: '#9b2f3a',
    comment: '#525d4e',
    function: '#1f5a85',
    type: '#6a3d8f',
    property: '#1f5a85',
    tag: '#156b45',
    attribute: '#8a4a12',
  },
  dark: {
    keyword: '#3fb27f',
    string: '#e2ad72',
    number: '#f0938f',
    constant: '#f0938f',
    comment: '#98a393',
    function: '#7db7e3',
    type: '#c3a3ea',
    property: '#7db7e3',
    tag: '#3fb27f',
    attribute: '#e2ad72',
  },
}

/** Headings step down from the screen title; from the third level on they are the size of the text. */
const HEADINGS = {
  h1: { fontSize: 24, lineHeight: 30 },
  h2: { fontSize: 21, lineHeight: 28 },
  h3: { fontSize: 18, lineHeight: 26 },
}

/** Replies in the app's type and colours, with code set in a recessed block. */
export function markdownStyle(
  theme: Pick<ISoftTheme, 'colorFont' | 'colorDark' | 'colorAccent'>,
  dark: boolean
): MarkdownStyle {
  const font = String(theme.colorFont)
  const well = String(theme.colorDark)
  const heading = (size: { fontSize: number; lineHeight: number }) => ({
    ...size,
    fontWeight: '600',
    color: font,
    marginTop: 8,
    marginBottom: 8,
  })
  return {
    paragraph: { ...type.reply, color: font, marginBottom: 12 },
    h1: heading(HEADINGS.h1),
    h2: heading(HEADINGS.h2),
    h3: heading(HEADINGS.h3),
    h4: heading(HEADINGS.h3),
    h5: heading(HEADINGS.h3),
    h6: heading(HEADINGS.h3),
    link: { color: String(theme.colorAccent), underline: true },
    list: {
      ...type.reply,
      color: font,
      marginBottom: 12,
      markerColor: font,
      bulletColor: font,
      // Numbers end where bullets are centred, and the text starts a gap after both.
      markerMinWidth: 18,
      gapWidth: 10,
      itemSpacing: 4,
    },
    blockquote: { ...type.reply, color: font, borderColor: String(theme.colorAccent), borderWidth: 3, gapWidth: 12 },
    code: { fontFamily: MONO, fontSize: 16, color: font, backgroundColor: well },
    codeBlock: {
      fontFamily: MONO,
      fontSize: 14,
      lineHeight: 21,
      color: font,
      backgroundColor: well,
      borderRadius: 12,
      padding: 12,
      marginTop: 4,
      marginBottom: 16,
      syntaxColors: dark ? SYNTAX.dark : SYNTAX.light,
    },
  }
}
