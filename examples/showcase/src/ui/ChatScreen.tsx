import { useMemo } from 'react'
import { FlatList, Linking, Pressable, StyleSheet, View } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SHADOW_OFFSET, SoftText, useSoftTheme } from 'react-native-soft-ui'
import { assistantStore, clear, dismissProblem, type Message, type Problem } from '../assistant/assistant'
import { useStore } from '../store'
import { Composer } from './Composer'
import { MessageRow } from './MessageRow'
import { RoundButton } from './RoundButton'
import { SettingsButton } from './SettingsSheet'
import { MARGIN, type } from './theme'
import { VoicePanel } from './VoicePanel'

export function ChatScreen() {
  const insets = useSafeAreaInsets()
  const reducedMotion = useReducedMotion()
  const { ready, phase, voiceMode, messages, problem } = useStore(assistantStore)
  const newestFirst = useMemo(() => [...messages].reverse(), [messages])
  const waiting = phase === 'thinking' && messages.at(-1)?.role === 'user'

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior="padding"
      // The bottom inset is behind the keyboard, so don't add it twice.
      keyboardVerticalOffset={-insets.bottom + 8}
    >
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <View style={styles.headerText}>
          <SoftText style={type.label}>Nitro Voice</SoftText>
          <SoftText style={[type.small, styles.dim]}>{ready ? 'Running on this phone' : 'Waking up'}</SoftText>
        </View>
        <SettingsButton />
        <RoundButton
          icon="edit"
          label="New conversation"
          size={44}
          disabled={messages.length === 0}
          onPress={() => void clear()}
        />
        {messages.length > 0 ? <Hairline edge="bottom" /> : null}
      </View>

      {messages.length === 0 ? (
        <View style={styles.empty}>
          <SoftText style={[type.title, styles.centred]} accessibilityRole="header">
            What's on your mind?
          </SoftText>
          <SoftText style={[type.body, styles.dim, styles.centred, styles.emptyText]}>
            Type or talk. Nothing you say leaves this phone.
          </SoftText>
        </View>
      ) : (
        <FlatList<Message>
          inverted
          data={newestFirst}
          keyExtractor={(m) => m.id}
          renderItem={({ item, index }) => <MessageRow message={item} writing={index === 0 && phase !== 'idle'} />}
          ListHeaderComponent={waiting ? <SoftText style={[type.reply, styles.dim]}>Thinking</SoftText> : null}
          contentContainerStyle={styles.messages}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        />
      )}

      {problem ? <ProblemRow problem={problem} /> : null}

      <Animated.View
        key={voiceMode ? 'voice' : 'text'}
        entering={reducedMotion ? undefined : FadeIn.duration(200)}
        style={{ paddingBottom: insets.bottom }}
      >
        {voiceMode ? <VoicePanel phase={phase} /> : <Composer phase={phase} />}
      </Animated.View>
    </KeyboardAvoidingView>
  )
}

function Hairline({ edge }: { edge: 'top' | 'bottom' }) {
  const { colorFont } = useSoftTheme()
  return <View style={[styles.hairline, { [edge]: 0, backgroundColor: colorFont.toString() }]} />
}

function ProblemRow({ problem }: { problem: Problem }) {
  const { colorAccent } = useSoftTheme()
  const action = problem.openSettings ? 'Open Settings' : 'Dismiss'
  return (
    <View style={styles.problem} accessibilityLiveRegion="polite">
      <SoftText style={[type.small, styles.problemText]} numberOfLines={4}>
        {problem.text}
      </SoftText>
      <Pressable
        onPress={() => {
          if (problem.openSettings) void Linking.openSettings()
          dismissProblem()
        }}
        accessibilityRole="button"
        hitSlop={14}
      >
        <SoftText style={[type.small, styles.action, { color: colorAccent.toString() }]}>{action}</SoftText>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: MARGIN, paddingRight: MARGIN - SHADOW_OFFSET },
  headerText: { flex: 1 },
  dim: { opacity: 0.65 },
  empty: { flex: 1, justifyContent: 'center', paddingHorizontal: MARGIN },
  centred: { textAlign: 'center' },
  emptyText: { marginTop: 4 },
  hairline: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, opacity: 0.25 },
  messages: { paddingHorizontal: MARGIN, paddingVertical: 12 },
  problem: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: MARGIN, paddingVertical: 10 },
  problemText: { flex: 1 },
  action: { fontWeight: '600' },
})
