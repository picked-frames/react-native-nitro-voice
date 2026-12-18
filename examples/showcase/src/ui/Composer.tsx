import { useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, View, type TextInput } from 'react-native'
import { SHADOW_OFFSET, SoftInput, useSoftTheme } from 'react-native-soft-ui'
import { interrupt, send, startVoice, type Phase } from '../assistant/assistant'
import { RoundButton } from './RoundButton'
import { MARGIN } from './theme'

/** Type a message, or start talking when there's nothing typed. */
export function Composer({ phase }: { phase: Phase }) {
  const accent = useSoftTheme().colorAccent.toString()
  // The field owns its text. Setting `value` from here can drop letters typed
  // while a reply is streaming in. SoftInput hands the ref on to its TextInput,
  // though its types don't say so.
  const input = useRef<TextInput>(null)
  const inputRef = { ref: input }
  // `text` is current even when a quick typist sends before the next render.
  const text = useRef('')
  const [typed, setTyped] = useState(false)
  const [sent, setSent] = useState(0)

  const onChangeText = (next: string) => {
    text.current = next
    setTyped(next.trim().length > 0)
  }

  const submit = () => {
    const message = text.current.trim()
    if (!message) return
    send(message)
    onChangeText('')
    setSent((n) => n + 1)
  }

  // After the render, because `clear()` does nothing while a keystroke is still
  // waiting to be rendered.
  useEffect(() => {
    if (sent > 0) input.current?.clear()
  }, [sent])

  return (
    <View style={styles.row}>
      <View style={styles.input}>
        <SoftInput
          {...inputRef}
          onChangeText={onChangeText}
          onSubmitEditing={submit}
          submitBehavior="submit"
          returnKeyType="send"
          enablesReturnKeyAutomatically
          placeholder="Message"
          accessibilityLabel="Message"
          maxLength={1000}
          // The field's height is fixed.
          maxFontSizeMultiplier={1.4}
          // On Android this would also paint over the selected text.
          selectionColor={Platform.OS === 'ios' ? accent : undefined}
          cursorColor={accent}
          height={48 + SHADOW_OFFSET * 2}
          borderRadius={24}
        />
      </View>
      {typed ? (
        <RoundButton icon="arrow-up" label="Send" onPress={submit} primary />
      ) : phase === 'idle' ? (
        <RoundButton icon="mic" label="Talk" onPress={() => void startVoice()} primary />
      ) : (
        <RoundButton icon="square" label="Stop this reply" onPress={() => void interrupt()} />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  // The shadows reach into the margin, so the visible edges line up with the text above.
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: MARGIN - SHADOW_OFFSET },
  input: { flex: 1, marginRight: 8 - SHADOW_OFFSET },
})
