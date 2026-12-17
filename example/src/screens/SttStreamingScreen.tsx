import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { NitroSTT } from 'react-native-nitro-voice'
import type { STTModelType } from 'react-native-nitro-voice'
import { Screen } from '../components/Screen'
import { Diagnostics } from '../components/Diagnostics'
import { ErrorCard } from '../components/ErrorCard'
import { Button, Card, Faint, Label, Picker, Row, Stat } from '../components/ui'
import { ProviderPicker } from '../components/ProviderPicker'
import { AudioSourcePicker } from '../components/AudioSourcePicker'
import { useUnmounted } from '../lib/useUnmounted'
import { s, useAppTheme } from '../theme'
import { ms } from '../lib/format'
import { log } from '../lib/log'
import { ensureMicPermission } from '../lib/permissions'
import { setSetting, useSettings } from '../lib/settings'
import { feedProgressLabel, useTestFeed } from '../lib/testAudio'
import { modelsOfKind, readyPath, useModelStates } from '../catalog/modelStore'

const SCOPE = 'stt-streaming'

/** Streaming recognition. Time-to-first-partial is the number that matters here. */
export function SttStreamingScreen() {
  const { c, type } = useAppTheme()
  const settings = useSettings()
  useModelStates() // re-render when a download completes

  const [stt, setStt] = useState<NitroSTT | null>(null)
  const [running, setRunning] = useState(false)
  const [starting, setStarting] = useState(false)
  const [partial, setPartial] = useState('')
  const [finals, setFinals] = useState<string[]>([])
  const [error, setError] = useState<string | undefined>()

  const startedAt = useRef(0)
  const firstPartial = useRef<number | undefined>(undefined)
  const partialCount = useRef(0)
  const [loadMs, setLoadMs] = useState<number | undefined>()
  const [ttfp, setTtfp] = useState<number | undefined>()
  const feed = useTestFeed(SCOPE)
  const cancelFeed = feed.cancel // stable; `feed` itself changes every render
  const [testAudio, setTestAudio] = useState(false)

  const streamingModels = modelsOfKind('stt').filter((m) => m.streaming)
  const options = streamingModels.map((m) => {
    const ready = !!readyPath(m.id)
    return {
      id: m.id,
      label: m.label,
      sublabel: String(m.type),
      disabled: !ready,
      disabledReason: ready ? undefined : 'Not downloaded — get it from Models',
    }
  })

  const selectedId = settings.sttStreamingModelId
  const modelPath = readyPath(selectedId)
  const model = streamingModels.find((m) => m.id === selectedId)

  const unmounted = useUnmounted()

  useEffect(() => {
    return () => {
      stt?.destroy().catch(() => {})
    }
  }, [stt])

  const stop = useCallback(async () => {
    if (!stt) return
    cancelFeed()
    await stt.destroy().catch(() => {})
    setStt(null)
    setRunning(false)
    log.event(SCOPE, 'stopped')
  }, [stt, cancelFeed])

  const resetTimings = () => {
    setTtfp(undefined)
    firstPartial.current = undefined
    partialCount.current = 0
  }

  /** Time to first partial is measured from the first sample fed. */
  const playTestAudio = async (engine: NitroSTT) => {
    resetTimings()
    await feed.play((buf, rate) => engine.feedAudio(buf, rate))
    startedAt.current = Date.now()
  }

  const start = async () => {
    if (!modelPath || !model?.type) return
    setError(undefined)
    setStarting(true)
    setPartial('')
    setFinals([])
    resetTimings()
    const useTest = settings.useTestAudio
    setTestAudio(useTest)

    try {
      if (!useTest) await ensureMicPermission()
      const t0 = Date.now()
      const engine = await NitroSTT.create({
        modelDir: modelPath,
        type: model.type as STTModelType,
        provider: settings.provider,
        numThreads: settings.numThreads,
      })

      await engine.startStreaming(
        {
          onPartial: (text) => {
            partialCount.current += 1
            if (firstPartial.current === undefined && text.length > 0) {
              firstPartial.current = Date.now() - startedAt.current
              setTtfp(firstPartial.current)
              log.event(SCOPE, `first partial after ${firstPartial.current} ms`)
            }
            setPartial(text)
          },
          onFinal: (text) => {
            log.event(SCOPE, `final: "${text}"`)
            setFinals((f) => [text, ...f])
            setPartial('')
          },
        },
        { mic: !useTest }
      )
      if (unmounted.current) {
        await engine.destroy()
        return
      }

      // create() only checks the files; the model itself loads when recognition starts.
      const loaded = Date.now() - t0
      setLoadMs(loaded)
      log.event(SCOPE, `model loaded in ${loaded} ms`)
      startedAt.current = Date.now()

      setStt(engine)
      setRunning(true)
      if (useTest) await playTestAudio(engine)
      else log.event(SCOPE, 'listening')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      log.error(SCOPE, msg)
    } finally {
      setStarting(false)
    }
  }

  return (
    <Screen subtitle="Partial results arrive as you speak.">
      <Picker
        label="Model"
        value={selectedId}
        options={options}
        onChange={(id) => setSetting('sttStreamingModelId', id)}
        emptyHint="No streaming models downloaded yet"
      />

      <Card>
        <Label>Transcript</Label>
        <View style={{ minHeight: 90, justifyContent: 'center', paddingVertical: s.sm }}>
          {partial ? (
            <Text style={[type.body, { fontSize: 20 }]}>{partial}</Text>
          ) : running ? (
            <Text style={type.dim}>
              {!testAudio ? 'Listening…' : feed.feeding ? feedProgressLabel(feed) : 'Test audio finished.'}
            </Text>
          ) : (
            <Faint>{settings.useTestAudio ? 'Start to play the test audio.' : 'Start listening and speak.'}</Faint>
          )}
        </View>

        {finals.length > 0 ? (
          <View style={{ gap: s.xs, marginTop: s.sm }}>
            <Label>Finalised</Label>
            {finals.slice(0, 5).map((f, i) => (
              <Text key={i} style={[type.dim, i === 0 && { color: c.text }]}>
                {f}
              </Text>
            ))}
          </View>
        ) : null}
      </Card>

      {error ? <ErrorCard title="Could not start" error={error} /> : null}

      <AudioSourcePicker locked={running || starting} />

      <Row style={{ gap: s.sm }}>
        <Button
          title={running ? 'Stop' : 'Start listening'}
          variant={running ? 'danger' : 'primary'}
          busy={starting}
          disabled={!modelPath}
          onPress={running ? stop : start}
          style={{ flex: 1 }}
        />
        {running && testAudio && !feed.feeding && stt ? (
          <Button
            title="Play again"
            onPress={() => playTestAudio(stt).catch((e) => setError(e instanceof Error ? e.message : String(e)))}
            style={{ flex: 1 }}
          />
        ) : null}
      </Row>

      <Diagnostics scope={SCOPE}>
        <ProviderPicker />
        <View style={{ gap: 2 }}>
          <Stat label="Model load" value={ms(loadMs)} />
          <Stat label="Time to first partial" value={ms(ttfp)} />
          <Stat label="Partials received" value={String(partialCount.current)} />
          <Stat label="Input" value={(running ? testAudio : settings.useTestAudio) ? 'test audio' : 'microphone'} />
          <Stat label="Provider requested" value={settings.provider} />
          <Stat label="Threads" value={String(settings.numThreads)} />
        </View>
      </Diagnostics>
    </Screen>
  )
}
