import React from 'react'
import { Linking, Text, View } from 'react-native'
import { Screen } from '../components/Screen'
import { Button, Card, Faint, Label, Stat } from '../components/ui'
import { c, s, type } from '../theme'

/** Maintained by hand — no build-time injection wired up yet. */
const VERSIONS = {
  library: '0.1.1 (working tree)',
  sherpaOnnx: 'v1.13.8',
  nitroModules: '0.36.5',
}

export function AboutScreen() {
  return (
    <Screen title="About" subtitle="Versions and licensing.">
      <Card>
        <Label>Versions</Label>
        <View style={{ gap: 2, marginTop: s.xs }}>
          <Stat label="react-native-nitro-voice" value={VERSIONS.library} />
          <Stat label="sherpa-onnx" value={VERSIONS.sherpaOnnx} />
          <Stat label="react-native-nitro-modules" value={VERSIONS.nitroModules} />
        </View>
      </Card>

      <Card>
        <Label>Licensing worth knowing</Label>
        <View style={{ gap: s.sm, marginTop: s.sm }}>
          <View>
            <Text style={type.body}>espeak-ng is GPL-3.0</Text>
            <Faint>
              Statically linked into any sherpa-onnx build with TTS enabled. VITS, Kokoro, Kitten and Matcha
              all use its phoneme data. If you ship a closed-source app, read this before relying on TTS.
            </Faint>
          </View>
          <View>
            <Text style={type.body}>TEN VAD has extra conditions</Text>
            <Faint>
              Apache-2.0 plus an Agora non-compete and a single-application deployment clause. This app does
              not bundle the weights — you download them yourself.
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

      <Card>
        <Label>Links</Label>
        <View style={{ gap: s.sm, marginTop: s.sm }}>
          <Button
            title="Library docs"
            variant="ghost"
            onPress={() => Linking.openURL('https://pickedframes.ca/react-native-nitro-voice')}
          />
          <Button
            title="sherpa-onnx model zoo"
            variant="ghost"
            onPress={() => Linking.openURL('https://k2-fsa.github.io/sherpa-onnx/')}
          />
        </View>
      </Card>

      <Faint>Everything in this app runs on device. No audio or text leaves the phone.</Faint>
      <View style={{ height: s.md, backgroundColor: c.bg }} />
    </Screen>
  )
}
