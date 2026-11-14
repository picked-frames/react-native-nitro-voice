import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { NitroSTT } from 'react-native-nitro-voice'
import type { STTModelType } from 'react-native-nitro-voice'
import { Screen } from '../components/Screen'
import { Diagnostics } from '../components/Diagnostics'
import { ErrorCard } from '../components/ErrorCard'
import { Button, Card, Faint, Label, Picker, Row, Stat } from '../components/ui'
import { ProviderPicker } from '../components/ProviderPicker'
import { c, s, type } from '../theme'
import { ms } from '../lib/format'
import { log } from '../lib/log'
import { ensureMicPermission } from '../lib/permissions'
import { setSetting, useSettings } from '../lib/settings'
import { modelsOfKind, readyPath, useModelStates } from '../catalog/modelStore'

const SCOPE = 'stt-streaming'

/** Streaming recognition. Time-to-first-partial is the number that matters here. */
export function SttStreamingScreen() {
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

  useEffect(() => {
    return () => {
      stt?.destroy().catch(() => {})
    }
  }, [stt])

  const stop = useCallback(async () => {
    if (!stt) return
    await stt.destroy().catch(() => {})
    setStt(null)
    setRunning(false)
    log.event(SCOPE, 'stopped')
  }, [stt])

  const start = async () => {
    if (!modelPath || !model?.type) return
    setError(undefined)
    setStarting(true)
    setPartial('')
    setFinals([])
    setTtfp(undefined)
    firstPartial.current = undefined
    partialCount.current = 0

    try {
      await ensureMicPermission()
      const t0 = Date.now()
      const engine = await NitroSTT.create({
        modelDir: modelPath,
        type: model.type as STTModelType,
        provider: settings.provider,
        numThreads: settings.numThreads,
      })
      const loaded = Date.now() - t0
      setLoadMs(loaded)
      log.event(SCOPE, `model loaded in ${loaded} ms`)

      startedAt.current = Date.now()
      await engine.startStreaming({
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
      })

      setStt(engine)
      setRunning(true)
      log.event(SCOPE, 'listening')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      log.error(SCOPE, msg)
    } finally {
      setStarting(false)
    }
  }

  return (
    <Screen title="Streaming STT" subtitle="Partial results arrive as you speak.">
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
            <Text style={[type.body, { fontSize: 18 }]}>{partial}</Text>
          ) : running ? (
            <Text style={[type.dim, { fontSize: 16 }]}>Listening…</Text>
          ) : (
            <Faint>Start listening and speak.</Faint>
          )}
        </View>

        {finals.length > 0 ? (
          <View style={{ gap: s.xs, marginTop: s.sm }}>
            <Label>Finalised</Label>
            {finals.slice(0, 5).map((f, i) => (
              <Text key={i} style={[type.dim, i === 0 && { color: c.accent }]}>
                {f}
              </Text>
            ))}
          </View>
        ) : null}
      </Card>

      {error ? <ErrorCard title="Could not start" error={error} /> : null}

      <Row style={{ gap: s.sm }}>
        <Button
          title={running ? 'Stop' : 'Start listening'}
          variant={running ? 'danger' : 'primary'}
          busy={starting}
          disabled={!modelPath}
          onPress={running ? stop : start}
          style={{ flex: 1 }}
        />
      </Row>

      <Diagnostics scope={SCOPE}>
        <ProviderPicker />
        <View style={{ gap: 2 }}>
          <Stat label="Model load" value={ms(loadMs)} />
          <Stat label="Time to first partial" value={ms(ttfp)} tone={ttfp !== undefined ? c.accent : undefined} />
          <Stat label="Partials received" value={String(partialCount.current)} />
          <Stat label="Provider requested" value={settings.provider} />
          <Stat label="Threads" value={String(settings.numThreads)} />
        </View>
      </Diagnostics>
    </Screen>
  )
}
