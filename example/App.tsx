import React, { useEffect, useState } from 'react'
import { BackHandler, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { c, radius, s, type } from './src/theme'
import { loadSettings } from './src/lib/settings'
import { log } from './src/lib/log'
import { refreshCatalog, scanInstalled } from './src/catalog/modelStore'

import { ModelsScreen } from './src/screens/ModelsScreen'
import { SttStreamingScreen } from './src/screens/SttStreamingScreen'
import { SttVadScreen } from './src/screens/SttVadScreen'
import { TtsScreen } from './src/screens/TtsScreen'
import { VadScreen } from './src/screens/VadScreen'
import { AudioTapScreen } from './src/screens/AudioTapScreen'
import { AssistantScreen } from './src/screens/AssistantScreen'
import { AboutScreen } from './src/screens/AboutScreen'

/**
 * A hand-rolled router rather than react-navigation.
 *
 * Eight flat screens don't need a navigation library, and every native
 * dependency avoided is one fewer thing that can break a build. If this app
 * grows nested navigation, swap it out then.
 */
type Route =
  | 'home'
  | 'models'
  | 'stt-streaming'
  | 'stt-vad'
  | 'tts'
  | 'vad'
  | 'audio'
  | 'assistant'
  | 'about'

const SECTIONS: { route: Route; title: string; blurb: string; tag: string }[] = [
  {
    route: 'assistant',
    title: 'Assistant',
    blurb: 'The whole loop — listen, think, speak — entirely on device.',
    tag: 'demo',
  },
  {
    route: 'stt-streaming',
    title: 'Streaming speech to text',
    blurb: 'Partial results as you talk. Native callbacks, no polling.',
    tag: 'stt',
  },
  {
    route: 'stt-vad',
    title: 'VAD-gated speech to text',
    blurb: 'Wait for a pause, then transcribe the whole utterance.',
    tag: 'stt',
  },
  { route: 'tts', title: 'Text to speech', blurb: 'Streaming synthesis and playback.', tag: 'tts' },
  {
    route: 'vad',
    title: 'Voice activity detection',
    blurb: 'Speech boundaries on their own. Silero and TEN.',
    tag: 'vad',
  },
  {
    route: 'audio',
    title: 'Microphone tap',
    blurb: 'Raw capture with no recogniser attached.',
    tag: 'audio',
  },
  { route: 'models', title: 'Models', blurb: 'Download, inspect, delete.', tag: 'setup' },
  { route: 'about', title: 'About', blurb: 'Versions and licences.', tag: 'info' },
]

export default function App() {
  const [route, setRoute] = useState<Route>('home')

  useEffect(() => {
    log.info('app', 'starting up')
    loadSettings()
      .then(() => refreshCatalog(process.env.EXPO_PUBLIC_R2_BASE_URL))
      .then(() => scanInstalled())
      .catch((e) => log.error('app', String(e)))
  }, [])

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (route === 'home') return false
      setRoute('home')
      return true
    })
    return () => sub.remove()
  }, [route])

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor={c.bg} />
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {route === 'home' ? (
          <Home onNavigate={setRoute} />
        ) : (
          <View style={{ flex: 1 }}>
            <ScreenFor route={route} />
            <BackBar onBack={() => setRoute('home')} />
          </View>
        )}
      </View>
    </SafeAreaProvider>
  )
}

function ScreenFor({ route }: { route: Route }) {
  switch (route) {
    case 'models':
      return <ModelsScreen />
    case 'stt-streaming':
      return <SttStreamingScreen />
    case 'stt-vad':
      return <SttVadScreen />
    case 'tts':
      return <TtsScreen />
    case 'vad':
      return <VadScreen />
    case 'audio':
      return <AudioTapScreen />
    case 'assistant':
      return <AssistantScreen />
    case 'about':
      return <AboutScreen />
    default:
      return null
  }
}

function Home({ onNavigate }: { onNavigate: (r: Route) => void }) {
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, paddingTop: insets.top + s.xl, paddingHorizontal: s.lg }}>
      <View style={{ marginBottom: s.xl }}>
        <Text style={st.wordmark}>nitro·voice</Text>
        <Text style={[type.dim, { marginTop: s.xs }]}>
          Offline speech for React Native. Everything below runs on this device.
        </Text>
      </View>

      <View style={{ gap: s.sm }}>
        {SECTIONS.map((sec) => (
          <Pressable
            key={sec.route}
            onPress={() => onNavigate(sec.route)}
            style={({ pressed }) => [st.card, pressed && { borderColor: c.accent, opacity: 0.9 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={type.heading}>{sec.title}</Text>
              <Text style={type.faint}>{sec.blurb}</Text>
            </View>
            <Text style={st.tag}>{sec.tag}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

function BackBar({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets()
  return (
    <View style={[st.backBar, { paddingBottom: insets.bottom || s.md }]}>
      <Pressable onPress={onBack} style={({ pressed }) => [st.backBtn, pressed && { opacity: 0.6 }]}>
        <Text style={{ color: c.accent, fontSize: 15, fontWeight: '700' }}>‹ All sections</Text>
      </Pressable>
    </View>
  )
}

const st = StyleSheet.create({
  wordmark: { fontSize: 30, fontWeight: '800', color: c.text, letterSpacing: -1 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s.md,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.lg,
    padding: s.lg,
  },
  tag: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: c.textFaint,
    textTransform: 'uppercase',
  },
  backBar: {
    borderTopWidth: 1,
    borderTopColor: c.border,
    backgroundColor: c.surface,
    paddingHorizontal: s.lg,
    paddingTop: s.md,
  },
  backBtn: { paddingVertical: s.xs },
})
