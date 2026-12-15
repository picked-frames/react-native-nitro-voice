import React, { useEffect, useRef, useState } from 'react'
import { TextInput, View } from 'react-native'
import { NitroTTS } from 'react-native-nitro-voice'
import type { TTSModelType } from 'react-native-nitro-voice'
import { Screen } from '../components/Screen'
import { Diagnostics } from '../components/Diagnostics'
import { ErrorCard } from '../components/ErrorCard'
import { Badge, Button, Card, Faint, Label, Picker, Row, Slider, Stat, Toggle } from '../components/ui'
import { ProviderPicker } from '../components/ProviderPicker'
import { radius, s, useAppTheme } from '../theme'
import { ms } from '../lib/format'
import { log } from '../lib/log'
import { setSetting, useSettings } from '../lib/settings'
import { modelsOfKind, readyPath, useModelStates } from '../catalog/modelStore'

const SCOPE = 'tts'
const DEFAULT_TEXT = 'Everything you are hearing was generated on this device. No audio left the phone.'

/**
 * The screen that makes the onGenerated / onDone split visible — the whole
 * reason the callback was split. At a real-time factor around 0.1, generation
 * finishes roughly ten times before the audio does.
 */
export function TtsScreen() {
  const { c } = useAppTheme()
  const settings = useSettings()
  useModelStates()

  const [tts, setTts] = useState<NitroTTS | null>(null)
  const [loading, setLoading] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [text, setText] = useState(DEFAULT_TEXT)
  const [error, setError] = useState<string | undefined>()

  const [loadMs, setLoadMs] = useState<number | undefined>()
  const [firstChunkMs, setFirstChunkMs] = useState<number | undefined>()
  const [generatedMs, setGeneratedMs] = useState<number | undefined>()
  const [doneMs, setDoneMs] = useState<number | undefined>()
  const [chunks, setChunks] = useState(0)
  const [samples, setSamples] = useState(0)
  const t0 = useRef(0)

  const ttsModels = modelsOfKind('tts')
  const options = ttsModels.map((m) => {
    const ready = !!readyPath(m.id)
    return {
      id: m.id,
      label: m.label,
      sublabel: String(m.type),
      disabled: !ready,
      disabledReason: ready ? undefined : 'Not downloaded',
    }
  })

  const model = ttsModels.find((m) => m.id === settings.ttsModelId)
  const modelPath = readyPath(settings.ttsModelId)

  // Re-create when the model or any init-time option changes.
  useEffect(() => {
    let cancelled = false
    let current: NitroTTS | undefined
    setTts(null)

    if (!modelPath || !model?.type) return
    setLoading(true)
    setError(undefined)
    const started = Date.now()
    NitroTTS.create({
      modelDir: modelPath,
      type: model.type as TTSModelType,
      speed: settings.ttsSpeed,
      playback: settings.ttsPlayback,
      provider: settings.provider,
      numThreads: settings.numThreads,
    })
      .then((engine) => {
        if (cancelled) {
          engine.destroy().catch(() => {})
          return
        }
        current = engine
        setLoadMs(Date.now() - started)
        setTts(engine)
        log.event(SCOPE, `loaded ${model.id} in ${Date.now() - started} ms`)
      })
      .catch((e) => {
        const msg = e instanceof Error ? e.message : String(e)
        setError(msg)
        log.error(SCOPE, msg)
      })
      .finally(() => !cancelled && setLoading(false))

    // Runs when an option changes and when the screen closes; a voice holds
    // hundreds of MB until it's destroyed.
    return () => {
      cancelled = true
      current?.destroy().catch(() => {})
    }
  }, [modelPath, model?.type, settings.ttsSpeed, settings.ttsPlayback, settings.provider, settings.numThreads])

  const stop = async () => {
    await tts?.stop().catch(() => {})
    // A stopped utterance never calls onDone.
    setSpeaking(false)
    log.event(SCOPE, 'stopped')
  }

  const speak = async () => {
    if (!tts) return
    setSpeaking(true)
    setFirstChunkMs(undefined)
    setGeneratedMs(undefined)
    setDoneMs(undefined)
    setChunks(0)
    setSamples(0)
    t0.current = Date.now()

    try {
      await tts.speak(text, {
        onAudioChunk: (buf) => {
          setChunks((n) => n + 1)
          setSamples((n) => n + buf.byteLength / 4)
          setFirstChunkMs((prev) => prev ?? Date.now() - t0.current)
        },
        onGenerated: () => {
          const v = Date.now() - t0.current
          setGeneratedMs(v)
          log.event(SCOPE, `onGenerated at ${v} ms`)
        },
        onDone: () => {
          const v = Date.now() - t0.current
          setDoneMs(v)
          setSpeaking(false)
          log.event(SCOPE, `onDone at ${v} ms`)
        },
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      log.error(SCOPE, msg)
      setSpeaking(false)
    }
  }

  const audioSeconds = tts && tts.sampleRate > 0 ? samples / tts.sampleRate : 0

  return (
    <Screen subtitle="Streaming synthesis, played on device.">
      <Picker
        label="Voice"
        value={settings.ttsModelId}
        options={options}
        onChange={(id) => setSetting('ttsModelId', id)}
        emptyHint="No TTS models downloaded yet"
      />

      <Card>
        <Label>Text</Label>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          style={{
            color: c.text,
            fontSize: 17,
            minHeight: 90,
            marginTop: s.sm,
            padding: s.md,
            backgroundColor: c.fill,
            borderRadius: radius.md,
            textAlignVertical: 'top',
          }}
          placeholder="Say something…"
          placeholderTextColor={c.textFaint}
        />
      </Card>

      {error ? <ErrorCard title="TTS error" error={error} /> : null}

      <Row style={{ gap: s.sm }}>
        <Button
          title="Speak"
          variant="primary"
          busy={loading || speaking}
          disabled={!tts || !text.trim()}
          onPress={speak}
          style={{ flex: 1 }}
        />
        <Button title="Stop" variant="danger" disabled={!tts} onPress={stop} />
      </Row>

      {/* The payoff of splitting the callback: these two numbers differ a lot. */}
      {generatedMs !== undefined ? (
        <Card>
          <Label>Timing</Label>
          <View style={{ gap: 2, marginTop: s.xs }}>
            <Stat label="First audio chunk" value={ms(firstChunkMs)} />
            <Stat label="onGenerated (all samples produced)" value={ms(generatedMs)} />
            <Stat label="onDone (playback finished)" value={ms(doneMs)} />
          </View>
          {doneMs !== undefined && generatedMs > 0 ? (
            <Faint>
              Playback finished {(doneMs / generatedMs).toFixed(1)}× later than generation. Reopening the microphone on
              onGenerated would have talked over {ms(doneMs - generatedMs)} of audio.
            </Faint>
          ) : null}
        </Card>
      ) : null}

      <Diagnostics scope={SCOPE}>
        <Toggle
          label="Library plays the audio"
          hint="Off: PCM is delivered to onAudioChunk only, and the iOS audio session is left alone."
          value={settings.ttsPlayback}
          onChange={(v) => setSetting('ttsPlayback', v)}
        />
        <Slider
          label="Speed"
          min={0.5}
          max={2}
          step={0.05}
          value={settings.ttsSpeed}
          onChange={(v) => setSetting('ttsSpeed', v)}
          format={(v) => `${v.toFixed(2)}×`}
        />
        <ProviderPicker />
        <View style={{ gap: 2 }}>
          <Stat label="Model load" value={ms(loadMs)} />
          <Stat label="Sample rate" value={tts ? `${tts.sampleRate} Hz` : '—'} />
          <Stat label="Speakers" value={tts ? String(tts.numSpeakers) : '—'} />
          <Stat label="Chunks" value={String(chunks)} />
          <Stat label="Audio generated" value={audioSeconds ? `${audioSeconds.toFixed(2)} s` : '—'} />
          <Stat
            label="RTF (generation)"
            value={audioSeconds && generatedMs ? (generatedMs / 1000 / audioSeconds).toFixed(3) : '—'}
          />
        </View>
        <Row style={{ gap: s.xs, flexWrap: 'wrap' }}>
          <Badge text={`playback ${settings.ttsPlayback ? 'on' : 'off'}`} />
          <Badge text={settings.provider} />
        </Row>
      </Diagnostics>
    </Screen>
  )
}
