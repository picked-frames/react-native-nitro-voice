import { useKeepAwake } from 'expo-keep-awake'
import { Fragment } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  SHADOW_OFFSET,
  SoftButton,
  SoftCard,
  SoftDivider,
  SoftProgress,
  SoftText,
  useSoftTheme,
} from 'react-native-soft-ui'
import { MODEL_LIST, TOTAL_BYTES, megabytes, modelBytes } from '../models/catalog'
import { downloadModels, downloads } from '../models/download'
import { useStore } from '../store'
import { MARGIN, type } from './theme'

/** First launch: fetch the models. Never shown again once they're on the phone. */
export function SetupScreen() {
  const insets = useSafeAreaInsets()
  const { colorAccent, colorAccentFont, colorFont } = useSoftTheme()
  const { status, received, error } = useStore(downloads)
  const downloading = status === 'downloading'

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom + 8 }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SoftText style={type.title} accessibilityRole="header">
          Nitro Voice Showcase Assistant
        </SoftText>
        <SoftText style={[type.body, styles.dim]}>
          Download the four models below just once, then use them without a connection for as long as you want.
        </SoftText>
        <View style={styles.card}>
          <View style={styles.models}>
            {MODEL_LIST.map((model, i) => (
              <Fragment key={model.id}>
                {i > 0 ? <SoftDivider /> : null}
                <View style={styles.model}>
                  <View style={styles.modelText}>
                    <SoftText style={type.label}>{model.job}</SoftText>
                    <SoftText style={[type.small, styles.dim]}>
                      {model.label}, {model.licence}
                    </SoftText>
                  </View>
                  <SoftText style={[type.small, styles.size]}>{megabytes(modelBytes(model))}</SoftText>
                </View>
              </Fragment>
            ))}
          </View>
        </View>
      </ScrollView>

      {error ? <SoftText style={[type.small, styles.note]}>{error}</SoftText> : null}
      {downloading ? (
        <View style={styles.progress}>
          <StayAwake />
          <SoftProgress value={received / TOTAL_BYTES} accessibilityLabel="Download progress" />
          <SoftText style={[type.small, styles.size, styles.progressText]}>
            {megabytes(received)} of {megabytes(TOTAL_BYTES)}
          </SoftText>
        </View>
      ) : (
        <View style={styles.button}>
          <SoftButton
            fullWidth
            height={52 + SHADOW_OFFSET * 2}
            borderRadius={26}
            pulse
            onPress={() => void downloadModels()}
          >
            <SoftText style={[type.label, { color: colorFont }]}>
              {received > 0
                ? `Continue, ${megabytes(TOTAL_BYTES - received)} left`
                : `Download ${megabytes(TOTAL_BYTES)}`}
            </SoftText>
          </SoftButton>
        </View>
      )}
    </View>
  )
}

/** The screen turning off would pause the download on Android. */
function StayAwake() {
  useKeepAwake()
  return null
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: MARGIN, paddingTop: 32, paddingBottom: 24, gap: 12 },
  dim: { opacity: 0.65 },
  // soft-ui surfaces include room for their shadow; pull it back into the margin.
  card: { marginHorizontal: -SHADOW_OFFSET, marginTop: 12 },
  models: { paddingHorizontal: 16, paddingVertical: 4 },
  model: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10 },
  modelText: { flex: 1 },
  size: { fontVariant: ['tabular-nums'] },
  hairline: { height: StyleSheet.hairlineWidth, opacity: 0.2 },
  note: { paddingHorizontal: MARGIN, paddingBottom: 8 },
  progress: { paddingHorizontal: MARGIN - 5, minHeight: 68, justifyContent: 'center' },
  progressText: { textAlign: 'center', marginTop: 4 },
  button: { paddingHorizontal: MARGIN - SHADOW_OFFSET, minHeight: 68 },
})
