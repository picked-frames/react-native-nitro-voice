import React from 'react'
import { Linking, Text, View } from 'react-native'
import { Screen } from '../components/Screen'
import { Button, Card, Divider, Faint, Label, Stat } from '../components/ui'
import { s, useAppTheme } from '../theme'

/** Maintained by hand — no build-time injection wired up yet. */
const VERSIONS = {
  library: '0.1.1 (working tree)',
  sherpaOnnx: 'v2.0.4',
  nitroModules: '0.36.5',
  llamaRn: '0.13.0',
}

export function AboutScreen() {
  const { type } = useAppTheme()
  return (
    <Screen subtitle="Versions and licensing.">
      <Card>
        <Label>Versions</Label>
        <View style={{ gap: 2, marginTop: s.xs }}>
          <Stat label="nitro-voice" value={VERSIONS.library} />
          <Stat label="sherpa-onnx" value={VERSIONS.sherpaOnnx} />
          <Stat label="nitro-modules" value={VERSIONS.nitroModules} />
          <Stat label="llama.rn (Assistant)" value={VERSIONS.llamaRn} />
        </View>
      </Card>

      <Card>
        <Label>Licensing worth knowing</Label>
        <View style={{ gap: s.md, marginTop: s.sm }}>
          <View>
            <Text style={type.body}>No GPL code is linked</Text>
            <Faint>
              sherpa-onnx 2.x removed espeak-ng, so TTS voices read text through a word-to-phoneme lexicon instead.
              Words missing from the lexicon are skipped. The shared English lexicon appears to be derived from
              espeak-ng's dictionary, so it is downloaded as data under GPL-3.0-or-later.
            </Faint>
          </View>
          <View>
            <Text style={type.body}>TEN VAD has extra conditions</Text>
            <Faint>
              Apache-2.0 plus an Agora non-compete and a single-application deployment clause, which is why this app
              doesn't offer it. The library supports it if you supply the weights yourself.
            </Faint>
          </View>
          <View>
            <Text style={type.body}>Models are licensed individually</Text>
            <Faint>
              The sherpa-onnx model zoo mixes Apache-2.0, MIT, CC-BY and non-commercial. Check the one you ship.
            </Faint>
          </View>
        </View>
      </Card>

      <Card style={{ paddingVertical: 0 }}>
        <Button
          title="Library docs"
          variant="ghost"
          style={{ alignItems: 'flex-start', paddingHorizontal: 0 }}
          onPress={() => Linking.openURL('https://pickedframes.ca/react-native-nitro-voice')}
        />
        <Divider />
        <Button
          title="sherpa-onnx model zoo"
          variant="ghost"
          style={{ alignItems: 'flex-start', paddingHorizontal: 0 }}
          onPress={() => Linking.openURL('https://k2-fsa.github.io/sherpa/onnx/pretrained_models/index.html')}
        />
      </Card>

      <Faint>Everything in this app runs on device. No audio or text leaves the phone.</Faint>
    </Screen>
  )
}
