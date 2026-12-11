import React, { useEffect, useMemo } from 'react'
import { Animated, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native'
import { DarkTheme, DefaultTheme, NavigationContainer, type Theme } from '@react-navigation/native'
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack'
import { makeStyles, radius, s, useAppTheme } from './src/theme'
import { PageTitleProvider, useCollapsingTitle } from './src/components/Screen'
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

type RootStack = {
  Home: undefined
  Assistant: undefined
  SttStreaming: undefined
  SttVad: undefined
  Tts: undefined
  Vad: undefined
  AudioTap: undefined
  Models: undefined
  About: undefined
}

type Section = {
  route: Exclude<keyof RootStack, 'Home'>
  title: string
  blurb: string
  component: React.ComponentType
}

/** Home is a grouped list, like Settings. Titles here are also the header titles. */
const GROUPS: { header: string; rows: Section[] }[] = [
  {
    header: 'Demo',
    rows: [
      {
        route: 'Assistant',
        title: 'Assistant',
        blurb: 'Listen, think and speak, entirely on device.',
        component: AssistantScreen,
      },
    ],
  },
  {
    header: 'Features',
    rows: [
      {
        route: 'SttStreaming',
        title: 'Streaming Speech to Text',
        blurb: 'Partial results as you talk.',
        component: SttStreamingScreen,
      },
      {
        route: 'SttVad',
        title: 'VAD-Gated Speech to Text',
        blurb: 'Transcribe each utterance after a pause.',
        component: SttVadScreen,
      },
      { route: 'Tts', title: 'Text to Speech', blurb: 'Streaming synthesis and playback.', component: TtsScreen },
      {
        route: 'Vad',
        title: 'Voice Activity Detection',
        blurb: 'Speech boundaries, Silero and TEN.',
        component: VadScreen,
      },
      {
        route: 'AudioTap',
        title: 'Microphone Tap',
        blurb: 'Raw capture with nothing attached.',
        component: AudioTapScreen,
      },
    ],
  },
  {
    header: 'Setup',
    rows: [
      { route: 'Models', title: 'Models', blurb: 'Download, inspect and delete.', component: ModelsScreen },
      { route: 'About', title: 'About', blurb: 'Versions and licences.', component: AboutScreen },
    ],
  },
]

const Stack = createNativeStackNavigator<RootStack>()

export default function App() {
  const { c, dark } = useAppTheme()

  useEffect(() => {
    log.info('app', 'starting up')
    loadSettings()
      .then(() => refreshCatalog(process.env.EXPO_PUBLIC_R2_BASE_URL))
      .then(() => scanInstalled())
      .catch((e) => log.error('app', String(e)))
  }, [])

  const navTheme: Theme = useMemo(() => {
    const base = dark ? DarkTheme : DefaultTheme
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: c.accent,
        background: c.bg,
        card: c.bg,
        text: c.text,
        border: c.border,
      },
    }
  }, [c, dark])

  return (
    <NavigationContainer theme={navTheme}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <Stack.Navigator
        // Screens draw their own title, level with their content (see useCollapsingTitle).
        screenLayout={({ children, options }) => (
          <PageTitleProvider value={options.title ?? ''}>{children}</PageTitleProvider>
        )}
        screenOptions={{
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
        }}
      >
        <Stack.Screen name="Home" component={Home} options={{ title: 'Nitro Voice' }} />
        {GROUPS.flatMap((g) => g.rows).map((row) => (
          <Stack.Screen key={row.route} name={row.route} component={row.component} options={{ title: row.title }} />
        ))}
      </Stack.Navigator>
    </NavigationContainer>
  )
}

function Home({ navigation }: NativeStackScreenProps<RootStack, 'Home'>) {
  const { c, type } = useAppTheme()
  const st = useSt()
  const { heading, scrollProps } = useCollapsingTitle()

  return (
    <Animated.ScrollView
      {...scrollProps}
      style={{ flex: 1, backgroundColor: c.bg }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: s.lg, paddingTop: s.sm, paddingBottom: s.xxl }}
    >
      {heading}
      <Text style={[type.faint, st.intro]}>
        Offline speech for React Native. Everything here runs on this device.
      </Text>

      {GROUPS.map((group) => (
        <View key={group.header} style={{ marginBottom: s.xl }}>
          <Text style={[type.faint, st.groupHeader]}>{group.header}</Text>
          <View style={st.group}>
            {group.rows.map((row, i) => (
              <Pressable
                key={row.route}
                onPress={() => navigation.navigate(row.route)}
                accessibilityRole="button"
                style={({ pressed }) => [st.row, pressed && { backgroundColor: c.fill }]}
              >
                <View style={[st.rowInner, i > 0 && st.rowDivider]}>
                  <View style={{ flex: 1 }}>
                    <Text style={type.body}>{row.title}</Text>
                    <Text style={type.faint}>{row.blurb}</Text>
                  </View>
                  <Text style={[st.chevron, { color: c.textFaint }]}>›</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </Animated.ScrollView>
  )
}

const useSt = makeStyles((c) =>
  StyleSheet.create({
    intro: { paddingHorizontal: s.lg, marginTop: s.xs, marginBottom: s.lg },
    groupHeader: { paddingHorizontal: s.lg, marginBottom: s.xs },
    group: { backgroundColor: c.surface, borderRadius: radius.lg, overflow: 'hidden' },
    row: { paddingLeft: s.lg },
    rowInner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: s.sm,
      paddingRight: s.lg,
      paddingVertical: s.md,
      minHeight: 44,
    },
    // Inset separator, starting at the text like a native grouped list.
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    chevron: { fontSize: 22, marginTop: -2 },
  })
)
