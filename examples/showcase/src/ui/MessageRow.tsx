import Feather from '@expo/vector-icons/Feather'
import { memo, useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import { EnrichedMarkdownText } from 'react-native-enriched-markdown'
import { resolveLightVector, SoftText, useSoftTheme } from 'react-native-soft-ui'
import type { Message } from '../assistant/assistant'
import { markdownStyle } from './markdown'
import { type } from './theme'

/**
 * Yours are pressed into the surface, the assistant's are text on it, drawn as
 * markdown so code comes out as a code block. The well uses React Native's own
 * inset shadows with the theme's colours, not a SoftCard: each of those is a
 * Skia canvas, too much memory for a long list on a phone that is also holding
 * a language model.
 *
 * `writing` marks the reply still coming in: new text fades in, where an older
 * reply appears at once. What the assistant did with its tools is listed above
 * its reply, as small notes.
 */
export const MessageRow = memo(function MessageRow({ message, writing }: { message: Message; writing: boolean }) {
  const { colorRoot, colorDark, colorLight, colorFont, colorAccent, isDark, lightFromDirection } = useSoftTheme()
  const style = useMemo(
    () => markdownStyle({ colorFont, colorDark, colorAccent }, isDark),
    [colorFont, colorDark, colorAccent, isDark]
  )
  if (message.role === 'assistant') {
    return (
      <View style={styles.reply}>
        {message.tools?.map((note, i) => (
          <View key={i} style={styles.note}>
            <Feather name={note.icon} size={15} color={colorFont} />
            <SoftText style={[type.small, styles.noteText]}>{note.text}</SoftText>
          </View>
        ))}
        {message.text ? (
          <EnrichedMarkdownText markdown={message.text} markdownStyle={style} streamingAnimation={writing} selectable />
        ) : null}
      </View>
    )
  }
  const { dx, dy } = resolveLightVector(lightFromDirection)
  return (
    <View
      style={[
        styles.mine,
        {
          backgroundColor: colorRoot.toString(),
          boxShadow: [
            { inset: true, offsetX: -dx * 3, offsetY: -dy * 3, blurRadius: 5, color: colorDark.toString() },
            { inset: true, offsetX: dx * 3, offsetY: dy * 3, blurRadius: 5, color: colorLight.toString() },
          ],
        },
      ]}
    >
      <SoftText style={type.body} selectable>
        {message.text}
      </SoftText>
    </View>
  )
})

const styles = StyleSheet.create({
  reply: { marginRight: 24, marginBottom: 24 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  noteText: { flexShrink: 1, opacity: 0.75 },
  mine: {
    alignSelf: 'flex-end',
    maxWidth: '84%',
    marginBottom: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
  },
})
