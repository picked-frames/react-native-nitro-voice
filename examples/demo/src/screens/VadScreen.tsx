import React, { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { NitroAudio, NitroVAD } from 'react-native-nitro-voice'
import type { VADModel } from 'react-native-nitro-voice'
import { Screen } from '../components/Screen'
import { Diagnostics } from '../components/Diagnostics'
import { ErrorCard } from '../components/ErrorCard'
import { Button, Card, Faint, Label, Picker, ProgressBar, Row, Slider, Stat } from '../components/ui'
import { AudioSourcePicker } from '../components/AudioSourcePicker'
import { useUnmounted } from '../lib/useUnmounted'
import { s, useAppTheme } from '../theme'
import { log } from '../lib/log'
import { ensureMicPermission } from '../lib/permissions'
import { setSetting, useSettings } from '../lib/settings'
import { feedProgressLabel, useTestFeed } from '../lib/testAudio'
import { modelById, modelsOfKind, readyPath, useModelStates } from '../catalog/modelStore'
import { Text } from 'react-native'

const SCOPE = 'vad'

/**
 * VAD on its own, driven by NitroAudio. Also the clearest demonstration of why
 * window size matters: 512 samples is one decision every 32 ms, 256 is 16 ms.
 */
export function VadScreen() {
  const { c, type } = useAppTheme()
  const settings = useSettings()
  useModelStates()

  const [vad, setVad] = useState<NitroVAD | null>(null)
  const [audio, setAudio] = useState<NitroAudio | null>(null)
  const [running, setRunning] = useState(false)
  const [starting, setStarting] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [level, setLevel] = useState(0)
  const [segments, setSegments] = useState<{ seconds: number; at: number }[]>([])
  const [error, setError] = useState<string | undefined>()
  const [windowSize, setWindowSize] = useState(0)
  const frames = useRef(0)
  const feed = useTestFeed(SCOPE)
  const [testAudio, setTestAudio] = useState(false)

  const options = modelsOfKind('vad').map((m) => {
    const ready = !!readyPath(m.id)
    return {
      id: m.id,
      label: m.label,
      sublabel: String(m.type),
      disabled: !ready,
      disabledReason: ready ? undefined : 'Not downloaded',
    }
  })

  const model = modelById(settings.vadModelId)
  const modelPath = readyPath(settings.vadModelId)

  const stop = async () => {
    feed.cancel()
    audio?.destroy()
    setAudio(null)
    vad?.destroy()
    setVad(null)
    setRunning(false)
    setSpeaking(false)
    setLevel(0)
    log.event(SCOPE, 'stopped')
  }

  const unmounted = useUnmounted()

  useEffect(() => {
    return () => {
      audio?.destroy()
      vad?.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio, vad])

  /** Mic frames and test audio take the same path: a level meter, then the VAD. */
  const handleFrame = (v: NitroVAD, buf: ArrayBuffer) => {
    frames.current += 1
    // Cheap peak meter straight off the frame.
    const f = new Float32Array(buf)
    let peak = 0
    for (let i = 0; i < f.length; i += 8) {
      const x = Math.abs(f[i])
      if (x > peak) peak = x
    }
    setLevel(peak)
    v.processChunk(buf)
  }

  // The bundled clips are 16 kHz, which is what processChunk expects.
  const playTestAudio = (v: NitroVAD) => feed.play((buf) => handleFrame(v, buf))

  const start = async () => {
    if (!modelPath) return
    setError(undefined)
    setStarting(true)
    setSegments([])
    frames.current = 0
    const useTest = settings.useTestAudio
    setTestAudio(useTest)

    try {
      if (!useTest) await ensureMicPermission()
      const v = await NitroVAD.create({
        modelPath,
        model: (model?.type as VADModel) ?? 'silero',
        threshold: settings.vadThreshold,
        minSilenceDuration: settings.vadMinSilence,
      })
      if (unmounted.current) {
        v.destroy()
        return
      }
      setWindowSize(v.windowSize)
      log.event(SCOPE, `VAD ready — window ${v.windowSize} samples (${((v.windowSize / 16000) * 1000).toFixed(0)} ms)`)

      v.start({
        onSpeechStart: () => {
          setSpeaking(true)
          log.event(SCOPE, 'speech start')
        },
        onSpeechEnd: (buf) => {
          setSpeaking(false)
          const seconds = buf.byteLength / 4 / 16000
          setSegments((sg) => [{ seconds, at: Date.now() }, ...sg])
          log.event(SCOPE, `speech end — ${seconds.toFixed(2)} s segment`)
        },
      })

      if (useTest) {
        setVad(v)
        setRunning(true)
        await playTestAudio(v)
      } else {
        const a = await NitroAudio.create({ sampleRate: 16000 })
        await a.start({ onFrame: (buf) => handleFrame(v, buf) })
        if (unmounted.current) {
          a.destroy()
          v.destroy()
          return
        }

        setVad(v)
        setAudio(a)
        setRunning(true)
        log.event(SCOPE, 'capture started')
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      log.error(SCOPE, msg)
      await stop()
    } finally {
      setStarting(false)
    }
  }

  return (
    <Screen subtitle="Speech boundaries, with no recogniser attached.">
      <Picker
        label="VAD model"
        value={settings.vadModelId}
        options={options}
        onChange={(id) => setSetting('vadModelId', id)}
        emptyHint="No VAD model downloaded yet"
      />

      <Card>
        <Label>Input</Label>
        <View style={{ marginTop: s.sm, gap: s.sm }}>
          <ProgressBar progress={level} tone={speaking ? c.speech : c.textFaint} />
          <Text style={[type.heading, { color: speaking ? c.speech : c.textFaint }]}>
            {running ? (speaking ? 'Speech' : 'Silence') : 'Idle'}
          </Text>
          {running && testAudio ? (
            <Faint>{feed.feeding ? feedProgressLabel(feed) : 'Test audio finished.'}</Faint>
          ) : null}
        </View>
      </Card>

      <Card>
        <Label>Segments</Label>
        {segments.length === 0 ? (
          <View style={{ minHeight: 50, justifyContent: 'center' }}>
            <Faint>{running && !testAudio ? 'Speak, then pause.' : 'Nothing yet.'}</Faint>
          </View>
        ) : (
          <View style={{ gap: 2, marginTop: s.xs }}>
            {segments.slice(0, 8).map((sg) => (
              <Stat key={sg.at} label={new Date(sg.at).toLocaleTimeString()} value={`${sg.seconds.toFixed(2)} s`} />
            ))}
          </View>
        )}
      </Card>

      {error ? <ErrorCard title="Could not start" error={error} /> : null}

      <AudioSourcePicker locked={running || starting} />

      <Row style={{ gap: s.sm }}>
        <Button
          title={running ? 'Stop' : 'Start'}
          variant={running ? 'danger' : 'primary'}
          busy={starting}
          disabled={!modelPath}
          onPress={running ? stop : start}
          style={{ flex: 1 }}
        />
        {running && testAudio && !feed.feeding && vad ? (
          <Button
            title="Play again"
            onPress={() => playTestAudio(vad).catch((e) => setError(e instanceof Error ? e.message : String(e)))}
            style={{ flex: 1 }}
          />
        ) : null}
      </Row>

      <Diagnostics scope={SCOPE}>
        <Slider
          label="Threshold"
          min={0.1}
          max={0.9}
          step={0.05}
          value={settings.vadThreshold}
          onChange={(v) => setSetting('vadThreshold', v)}
        />
        <Slider
          label="Min silence (s)"
          min={0.1}
          max={2}
          step={0.05}
          value={settings.vadMinSilence}
          onChange={(v) => setSetting('vadMinSilence', v)}
        />
        <View style={{ gap: 2 }}>
          <Stat label="Family" value={String(model?.type ?? '—')} />
          <Stat label="Window" value={windowSize ? `${windowSize} samples` : '—'} />
          <Stat
            label="Decision granularity"
            value={windowSize ? `${((windowSize / 16000) * 1000).toFixed(0)} ms` : '—'}
          />
          <Stat label="Input" value={(running ? testAudio : settings.useTestAudio) ? 'test audio' : 'microphone'} />
          <Stat label="Frames fed" value={String(frames.current)} />
          <Stat label="Segments" value={String(segments.length)} />
        </View>
      </Diagnostics>
    </Screen>
  )
}
