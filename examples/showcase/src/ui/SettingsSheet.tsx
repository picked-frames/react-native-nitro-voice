import { memo, useState, type ReactNode } from 'react'
import { Modal, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { SHADOW_OFFSET, SoftBackground, SoftSwitch, SoftTabs, SoftText } from 'react-native-soft-ui'
import { assistantStore, changeVoice, endVoice, hush, setReadAloud } from '../assistant/assistant'
import { MODEL_LIST } from '../models/catalog'
import { APPEARANCES, changeSettings, settings, SPEEDS, VOICES, type Speed, type Voice } from '../settings'
import { useStore } from '../store'
import { RoundButton } from './RoundButton'
import { MARGIN, type } from './theme'

/**
 * The button and the sheet it opens. Memoised, because the chat screen renders
 * again for every word of a reply and the sheet has a lot to draw.
 */
export const SettingsButton = memo(function SettingsButton() {
  const [visible, setVisible] = useState(false)
  const open = () => {
    // The microphone would hear the voice samples.
    if (assistantStore.get().voiceMode) void endVoice()
    setVisible(true)
  }
  const close = () => {
    setVisible(false)
    // Don't let a sample run on over the conversation.
    void hush()
  }
  return (
    <>
      <RoundButton icon="settings" label="Settings" size={44} onPress={open} />
      <Modal
        visible={visible}
        onRequestClose={close}
        animationType="slide"
        presentationStyle="pageSheet"
        allowSwipeDismissal
        statusBarTranslucent
        navigationBarTranslucent
      >
        {/* A sheet has insets of its own. */}
        <SafeAreaProvider>
          <SoftBackground>
            <Content onClose={close} />
          </SoftBackground>
        </SafeAreaProvider>
      </Modal>
    </>
  )
})

function Content({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets()
  const { fontScale } = useWindowDimensions()
  const { voice, speed, readAloud, appearance } = useStore(settings)

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <SoftText style={[type.title, styles.grow]} accessibilityRole="header">
          Settings
        </SoftText>
        <RoundButton icon="x" label="Close settings" size={44} onPress={onClose} />
      </View>

      <Section title="Voice" note="Tap a name to hear it. Emma and George are British.">
        <Keys
          names={Object.keys(VOICES) as Voice[]}
          perRow={fontScale > 1.3 ? 2 : 4}
          value={voice}
          onPress={(name) => void changeVoice({ voice: name })}
        />
      </Section>

      <Section title="Speed">
        <Keys
          names={Object.keys(SPEEDS) as Speed[]}
          value={speed}
          onPress={(name) => void changeVoice({ speed: name })}
        />
      </Section>

      <View style={styles.switch}>
        <View style={styles.grow}>
          <SoftText style={type.label}>Read replies aloud</SoftText>
          <SoftText style={[type.small, styles.dim]}>When this is off, only voice conversations are spoken.</SoftText>
        </View>
        <SoftSwitch
          value={readAloud}
          onValueChange={setReadAloud}
          accessibilityLabel="Read replies aloud"
          variant={'rectangular'}
        />
      </View>

      <Section title="Appearance">
        <Keys names={APPEARANCES} value={appearance} onPress={(name) => changeSettings({ appearance: name })} />
      </Section>

      <View style={styles.models}>
        <SoftText style={type.label}>Models on this phone</SoftText>
        {MODEL_LIST.map((model) => (
          <SoftText key={model.id} style={[type.small, styles.dim]}>
            {model.label}, {model.licence}
          </SoftText>
        ))}
      </View>
    </ScrollView>
  )
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionTitle}>
        <SoftText style={type.label} accessibilityRole="header">
          {title}
        </SoftText>
        {note ? <SoftText style={[type.small, styles.dim]}>{note}</SoftText> : null}
      </View>
      {children}
    </View>
  )
}

interface KeysProps<T extends string> {
  names: readonly T[]
  /** Few enough for the names to fit at the current text size. All in one row if left out. */
  perRow?: number
  value: T
  onPress: (name: T) => void
}

/** One bank of keys, like the presets on a radio. Pressing the one that's in counts too. */
function Keys<T extends string>({ names, perRow = names.length, value, onPress }: KeysProps<T>) {
  const rows: T[][] = []
  for (let i = 0; i < names.length; i += perRow) rows.push(names.slice(i, i + perRow))
  return rows.map((row) => (
    <SoftTabs
      key={row[0]}
      tabs={row.map((name) => ({ key: name, label: name }))}
      value={value}
      onValueChange={(name) => onPress(name as T)}
      style={styles.keys}
    />
  ))
}

const styles = StyleSheet.create({
  // soft-ui surfaces include room for their shadow; pull it back into the margin.
  content: { paddingHorizontal: MARGIN - SHADOW_OFFSET },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: SHADOW_OFFSET },
  grow: { flex: 1 },
  dim: { opacity: 0.65 },
  section: { marginTop: 24 },
  sectionTitle: { paddingHorizontal: SHADOW_OFFSET, marginBottom: 4 },
  // Two rows read as one bank when only one shadow's width is between them.
  keys: { marginBottom: -SHADOW_OFFSET },
  switch: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 40, paddingLeft: SHADOW_OFFSET },
  models: { marginTop: 40, paddingHorizontal: SHADOW_OFFSET, gap: 2 },
})
