import { useKeepAwake } from 'expo-keep-awake'
import { StyleSheet, View } from 'react-native'
import { SoftText } from 'react-native-soft-ui'
import { endVoice, interrupt, type Phase } from '../assistant/assistant'
import { Dial } from './Dial'
import { RoundButton } from './RoundButton'
import { MARGIN, type } from './theme'

const STATUS: Record<Phase, string> = {
  idle: '',
  starting: 'Getting ready',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Tap to interrupt',
}

/** Hands-free conversation. Takes the composer's place until you go back to typing. */
export function VoicePanel({ phase }: { phase: Phase }) {
  useKeepAwake()
  return (
    <View style={styles.panel}>
      <Dial phase={phase} onPress={() => void (phase === 'listening' ? endVoice() : interrupt())} />
      <SoftText style={[type.label, styles.status]} accessibilityLiveRegion="polite">
        {STATUS[phase]}
      </SoftText>
      <View style={styles.keyboard}>
        <RoundButton icon="type" label="Type instead" onPress={() => void endVoice()} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { alignItems: 'center', paddingTop: 8 },
  status: { marginTop: 8, marginBottom: 12 },
  keyboard: { position: 'absolute', left: MARGIN - 8, bottom: 0 },
})
