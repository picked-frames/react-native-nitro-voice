import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { NitroSTT, NitroTTS } from 'react-native-nitro-voice'
import type { STTModelType, TTSModelType, VADModel } from 'react-native-nitro-voice'
import { Screen } from '../components/Screen'
import { Diagnostics } from '../components/Diagnostics'
import { ErrorCard } from '../components/ErrorCard'
import { Badge, Button, Card, Faint, Label, Row, Stat } from '../components/ui'
import { c, s, type } from '../theme'
import { ms } from '../lib/format'
import { log } from '../lib/log'
import { ensureMicPermission } from '../lib/permissions'
import { useSettings } from '../lib/settings'
import { modelById, readyPath, useModelStates } from '../catalog/modelStore'

const SCOPE = 'assistant'

type Turn = { role: 'user' | 'assistant'; text: string; at: number }

/**
 * The full loop: listen → (think) → speak → listen again.
 *
 * The LLM slot is deliberately a stub for now. Everything around it is the part
 * that needs proving, and it exercises the one thing that was actually broken
 * before: reopening the microphone on `onDone` rather than `onGenerated`. Do it
 * on `onGenerated` and the assistant transcribes its own voice.
 */
export function AssistantScreen() {
  const settings = useSettings()
  useModelStates()

  const [turns, setTurns] = useState<Turn[]>([])
  const [phase, setPhase] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('idle')
  const [error, setError] = useState<string | undefined>()
  const [timings, setTimings] = useState<{ stt?: number; think?: number; ttfa?: number; total?: number }>({})

  const stt = useRef<NitroSTT | null>(null)
  const tts = useRef<NitroTTS | null>(null)
  const turnStart = useRef(0)

  const sttModel = modelById(settings.sttOfflineModelId)
  const sttPath = readyPath(settings.sttOfflineModelId)
  const ttsModel = modelById(settings.ttsModelId)
  const ttsPath = readyPath(settings.ttsModelId)
  const vadModel = modelById(settings.vadModelId)
  const vadPath = readyPath(settings.vadModelId)
  const ready = !!sttPath && !!ttsPath && !!vadPath

  const teardown = useCallback(async () => {
    await stt.current?.destroy().catch(() => {})
    await tts.current?.destroy().catch(() => {})
    stt.current = null
    tts.current = null
    setPhase('idle')
  }, [])

  useEffect(() => {
    return () => {
      void teardown()
    }
  }, [teardown])

  /** Placeholder for the LLM. Swap for llama.rn when the model ships. */
  const think = async (utterance: string): Promise<string> => {
    await new Promise((r) => setTimeout(r, 60))
    return `You said: ${utterance}`
  }

  const respond = async (utterance: string) => {
    const engine = tts.current
    if (!engine) return
    setPhase('thinking')
    const tThink = Date.now()
    const reply = await think(utterance)
    const thinkMs = Date.now() - tThink
    setTurns((t) => [{ role: 'assistant', text: reply, at: Date.now() }, ...t])

    setPhase('speaking')
    const tSpeak = Date.now()
    let ttfa: number | undefined

    // speakUntilDone resolves on onDone — after playback, not after generation.
    await engine.speakUntilDone(reply, {
      onAudioChunk: () => {
        ttfa = ttfa ?? Date.now() - tSpeak
      },
    })

    setTimings((prev) => ({
      ...prev,
      think: thinkMs,
      ttfa,
      total: Date.now() - turnStart.current,
    }))
    log.event(SCOPE, `turn complete in ${Date.now() - turnStart.current} ms`)

    // Safe to listen again only now.
    setPhase('listening')
  }

  const start = async () => {
    if (!ready || !sttModel?.type || !ttsModel?.type) return
    setError(undefined)
    setTurns([])
    setTimings({})

    try {
      await ensureMicPermission()
      tts.current = await NitroTTS.create({
        modelDir: ttsPath!,
        type: ttsModel.type as TTSModelType,
        speed: settings.ttsSpeed,
        provider: settings.provider,
        numThreads: settings.numThreads,
      })

      stt.current = await NitroSTT.create({
        modelDir: sttPath!,
        type: sttModel.type as STTModelType,
        language: 'en',
        provider: settings.provider,
        numThreads: settings.numThreads,
      })

      await stt.current.startVADGated(
        {
          modelPath: vadPath!,
          model: (vadModel?.type as VADModel) ?? 'silero',
          threshold: settings.vadThreshold,
          minSilenceDuration: settings.vadMinSilence,
        },
        {
          onTranscript: (text) => {
            if (!text.trim()) return
            turnStart.current = Date.now()
            setTimings({ stt: undefined })
            setTurns((t) => [{ role: 'user', text, at: Date.now() }, ...t])
            log.event(SCOPE, `heard: "${text}"`)
            void respond(text)
          },
        }
      )

      setPhase('listening')
      log.event(SCOPE, 'assistant running')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      log.error(SCOPE, msg)
      await teardown()
    }
  }

  const phaseColor =
    phase === 'listening' ? c.speech : phase === 'speaking' ? c.accent : phase === 'thinking' ? c.warn : c.textFaint

  return (
    <Screen title="Assistant" subtitle="Listen, think, speak — all on device.">
      <Card tone="raised">
        <Row>
          <View style={{ flex: 1 }}>
            <Label>State</Label>
            <Text style={[type.title, { color: phaseColor }]}>
              {phase === 'idle' ? 'Idle' : phase[0].toUpperCase() + phase.slice(1)}
            </Text>
          </View>
          <Badge text="LLM stubbed" tone={c.warn} />
        </Row>
      </Card>

      {!ready ? (
        <Card>
          <Label>Needs three models</Label>
          <View style={{ gap: 2, marginTop: s.xs }}>
            <Stat label="Offline recogniser" value={sttPath ? 'ready' : 'missing'} tone={sttPath ? c.ok : c.warn} />
            <Stat label="Voice" value={ttsPath ? 'ready' : 'missing'} tone={ttsPath ? c.ok : c.warn} />
            <Stat label="VAD" value={vadPath ? 'ready' : 'missing'} tone={vadPath ? c.ok : c.warn} />
          </View>
          <Faint>Pick them on the STT, TTS and VAD screens, or download from Models.</Faint>
        </Card>
      ) : null}

      <Card>
        <Label>Conversation</Label>
        {turns.length === 0 ? (
          <View style={{ minHeight: 80, justifyContent: 'center' }}>
            <Faint>{phase === 'listening' ? 'Say something.' : 'Not started.'}</Faint>
          </View>
        ) : (
          <View style={{ gap: s.sm, marginTop: s.sm }}>
            {turns.slice(0, 10).map((t) => (
              <View key={t.at + t.role}>
                <Faint>{t.role === 'user' ? 'You' : 'Assistant'}</Faint>
                <Text style={[type.body, t.role === 'assistant' && { color: c.accent }]}>{t.text}</Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      {error ? <ErrorCard title="Could not start" error={error} /> : null}

      <Button
        title={phase === 'idle' ? 'Start' : 'Stop'}
        variant={phase === 'idle' ? 'primary' : 'danger'}
        disabled={!ready}
        onPress={phase === 'idle' ? start : teardown}
      />

      <Diagnostics scope={SCOPE}>
        <View style={{ gap: 2 }}>
          <Stat label="Think (stub)" value={ms(timings.think)} />
          <Stat label="Time to first audio" value={ms(timings.ttfa)} />
          <Stat label="Turn total" value={ms(timings.total)} tone={c.accent} />
          <Stat label="Provider" value={settings.provider} />
        </View>
        <Faint>
          The microphone reopens on onDone, not onGenerated. On onGenerated the assistant would still be
          speaking and would transcribe itself.
        </Faint>
      </Diagnostics>
    </Screen>
  )
}
