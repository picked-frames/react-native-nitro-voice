import { useEffect } from 'react'
import { Appearance, AppState, StatusBar, useColorScheme, useWindowDimensions } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { SoftBackground, SoftThemeProvider, useSoftTheme } from 'react-native-soft-ui'
import { assistantStore, endVoice, load } from './src/assistant/assistant'
import { downloads } from './src/models/download'
import { settings } from './src/settings'
import { useStore } from './src/store'
import { ChatScreen } from './src/ui/ChatScreen'
import { SetupScreen } from './src/ui/SetupScreen'
import { themes } from './src/ui/theme'

export default function App() {
  const { appearance } = useStore(settings)
  const system = useColorScheme() === 'dark' ? 'dark' : 'light'
  const scheme = appearance === 'System' ? system : appearance === 'Dark' ? 'dark' : 'light'

  // So the keyboard, the edge of the settings sheet and system alerts match the app.
  useEffect(() => {
    Appearance.setColorScheme(appearance === 'System' ? 'unspecified' : appearance === 'Dark' ? 'dark' : 'light')
  }, [appearance])

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <SoftThemeProvider defaultTheme={themes[scheme]} maxFontSizeMultiplier={1.6}>
            <StatusBar barStyle={scheme === 'dark' ? 'light-content' : 'dark-content'} />
            <Main scheme={scheme} />
          </SoftThemeProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

function Main({ scheme }: { scheme: keyof typeof themes }) {
  const { name, updateTheme } = useSoftTheme()
  const ready = useStore(downloads).status === 'ready'
  // Text already on screen doesn't lay itself out again when the system text size changes.
  const { fontScale } = useWindowDimensions()

  // The provider only reads its theme once, so follow the setting here.
  useEffect(() => {
    if (name !== themes[scheme].name) updateTheme(themes[scheme])
  }, [name, scheme, updateTheme])

  useEffect(() => {
    if (ready) void load()
  }, [ready])

  // iOS doesn't let an app in the background use the GPU, which the LLM runs on.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background' && assistantStore.get().phase !== 'idle') void endVoice()
    })
    return () => subscription.remove()
  }, [])

  return <SoftBackground>{ready ? <ChatScreen key={fontScale} /> : <SetupScreen key={fontScale} />}</SoftBackground>
}
