import React, { useCallback, useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { NitroSTT } from 'react-native-nitro-voice'
import type { STTModelType, VADModel } from 'react-native-nitro-voice'
import { Screen } from '../components/Screen'
import { Diagnostics } from '../components/Diagnostics'
import { ErrorCard } from '../components/ErrorCard'
import { Button, Card, Faint, Label, Picker, Slider, Stat } from '../components/ui'
import { ProviderPicker } from '../components/ProviderPicker'
import { c, s, type } from '../theme'
import { ms } from '../lib/format'
import { log } from '../lib/log'
import { ensureMicPermission } from '../lib/permissions'
import { setSetting, useSettings } from '../lib/settings'
import { modelById, modelsOfKind, readyPath, useModelStates } from '../catalog/modelStore'

const SCOPE = 'stt-vad'

/**
 * VAD-gated recognition: wait for a pause, then transcribe the whole utterance.
 * This is the mode a voice assistant actually wants.
 */
export function SttVadScreen() {
  const settings = useSettings()
  useModelStates()

  const [stt, setStt] = useState<NitroSTT | null>(null)
  const [running, setRunning] = useState(false)
  const [starting, setStarting] = useState(false)
  const [transcripts, setTranscripts] = useState<{ text: string; at: number }[]>([])
  const [error, setError] = useState<string | undefined>()
  const [loadMs, setLoadMs] = useState<number | undefined>()

  const offlineModels = modelsOfKind('stt').filter((m) => !m.streaming)
  const sttOptions = offlineModels.map((m) => {
    const ready = !!readyPath(m.id)
    return {
      id: m.id,
      label: m.label,
      sublabel: String(m.type),
      disabled: !ready,
      disabledReason: ready ? undefined : 'Not downloaded',
    }
  })
  const vadOptions = modelsOfKind('vad').map((m) => {
    const ready = !!readyPath(m.id)
    return {
      id: m.id,
      label: m.label,
      sublabel: String(m.type),
      disabled: !ready,
      disabledReason: ready ? undefined : 'Not downloaded',
    }
  })

  const sttModel = offlineModels.find((m) => m.id === settings.sttOfflineModelId)
  const sttPath = readyPath(settings.sttOfflineModelId)
  const vadModel = modelById(settings.vadModelId)
  const vadPath = readyPath(settings.vadModelId)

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
    if (!sttPath || !sttModel?.type || !vadPath) return
    setError(undefined)
    setStarting(true)
    setTranscripts([])

    try {
      await ensureMicPermission()
      const t0 = Date.now()
      const engine = await NitroSTT.create({
        modelDir: sttPath,
        type: sttModel.type as STTModelType,
        language: 'en',
        provider: settings.provider,
        numThreads: settings.numThreads,
      })
      const loaded = Date.now() - t0
      setLoadMs(loaded)
      log.event(SCOPE, `model loaded in ${loaded} ms`)

      await engine.startVADGated(
        {
          modelPath: vadPath,
          model: (vadModel?.type as VADModel) ?? 'silero',
          threshold: settings.vadThreshold,
          minSilenceDuration: settings.vadMinSilence,
        },
        {
          onTranscript: (text) => {
            log.event(SCOPE, `transcript: "${text}"`)
            setTranscripts((t) => [{ text, at: Date.now() }, ...t])
          },
        }
      )

      setStt(engine)
      setRunning(true)
      log.event(SCOPE, 'listening (VAD-gated)')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      log.error(SCOPE, msg)
    } finally {
      setStarting(false)
    }
  }

  const ready = !!sttPath && !!vadPath

  return (
    <Screen title="VAD-gated STT" subtitle="Speak, pause, and the utterance is transcribed.">
      <Picker
        label="Recogniser"
        value={settings.sttOfflineModelId}
        options={sttOptions}
        onChange={(id) => setSetting('sttOfflineModelId', id)}
        emptyHint="No offline models downloaded yet"
      />
      <Picker
        label="VAD"
        value={settings.vadModelId}
        options={vadOptions}
        onChange={(id) => setSetting('vadModelId', id)}
        emptyHint="No VAD model downloaded yet"
      />

      <Card>
        <Label>Utterances</Label>
        {transcripts.length === 0 ? (
          <View style={{ minHeight: 70, justifyContent: 'center' }}>
            <Faint>{running ? 'Listening — speak, then pause.' : 'Nothing yet.'}</Faint>
          </View>
        ) : (
          <View style={{ gap: s.sm, marginTop: s.sm }}>
            {transcripts.slice(0, 8).map((t, i) => (
              <Text key={t.at} style={[type.body, i > 0 && { color: c.textDim }]}>
                {t.text}
              </Text>
            ))}
          </View>
        )}
      </Card>

      {error ? <ErrorCard title="Could not start" error={error} /> : null}

      <Button
        title={running ? 'Stop' : 'Start listening'}
        variant={running ? 'danger' : 'primary'}
        busy={starting}
        disabled={!ready}
        onPress={running ? stop : start}
      />

      <Diagnostics scope={SCOPE}>
        <Slider
          label="VAD threshold"
          min={0.1}
          max={0.9}
          step={0.05}
          value={settings.vadThreshold}
          onChange={(v) => setSetting('vadThreshold', v)}
        />
        <Slider
          label="Min silence to end speech (s)"
          min={0.1}
          max={2}
          step={0.05}
          value={settings.vadMinSilence}
          onChange={(v) => setSetting('vadMinSilence', v)}
        />
        <ProviderPicker />
        <View style={{ gap: 2 }}>
          <Stat label="Model load" value={ms(loadMs)} />
          <Stat label="Utterances" value={String(transcripts.length)} />
          <Stat label="VAD family" value={String(vadModel?.type ?? '—')} />
        </View>
      </Diagnostics>
    </Screen>
  )
}
