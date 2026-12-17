import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { NitroSTT, NitroTTS } from 'react-native-nitro-voice'
import type { STTModelType, TTSModelType, VADModel } from 'react-native-nitro-voice'
import { Screen } from '../components/Screen'
import { Diagnostics } from '../components/Diagnostics'
import { ErrorCard } from '../components/ErrorCard'
import { AudioSourcePicker } from '../components/AudioSourcePicker'
import { Badge, Button, Card, Faint, Label, Picker, Row, Stat } from '../components/ui'
import { s, useAppTheme } from '../theme'
import { ms } from '../lib/format'
import { LocalChat } from '../lib/llm'
import { log } from '../lib/log'
import { ensureMicPermission } from '../lib/permissions'
import { setSetting, useSettings } from '../lib/settings'
import { feedProgressLabel, testAudioById, useTestFeed, type ClipId } from '../lib/testAudio'
import { modelById, modelsOfKind, readyPath, useModelStates } from '../catalog/modelStore'

const SCOPE = 'assistant'

type Turn = { role: 'user' | 'assistant'; text: string; at: number }

/**
 * The full loop: listen → think → speak → listen again.
 *
 * Thinking is a local LLM through llama.rn when one is downloaded, and an echo
 * when not, so the loop can be tested without a 400 MB download. The part that
 * needs proving either way is closing the microphone for the length of a
 * reply, and reopening it on `onDone` rather than `onGenerated`. Leave it
 * open, or reopen it on `onGenerated`, and the assistant transcribes its own
 * voice.
 */
export function AssistantScreen() {
  const { c, type } = useAppTheme()
  const settings = useSettings()
  useModelStates()

  const [turns, setTurns] = useState<Turn[]>([])
  const [phase, setPhase] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('idle')
  const [error, setError] = useState<string | undefined>()
  /** Loading the engines; with an LLM this can take seconds. */
  const [starting, setStarting] = useState(false)
  const [timings, setTimings] = useState<{
    stt?: number
    think?: number
    tokensPerSecond?: number
    ttfa?: number
    total?: number
  }>({})
  /** The reply so far, while the LLM is still writing it. */
  const [draft, setDraft] = useState('')
  /** The LLM in use this session, or undefined for the echo. */
  const [llmInfo, setLlmInfo] = useState<{ label: string; backend: string; loadMs: number } | undefined>()

  const stt = useRef<NitroSTT | null>(null)
  const tts = useRef<NitroTTS | null>(null)
  const llm = useRef<LocalChat | null>(null)
  /** The reply in progress, so a stop can wait for it before releasing the LLM. */
  const thinking = useRef<Promise<unknown> | null>(null)
  /** The engines being loaded, so a stop can wait for them before freeing them. */
  const loading = useRef<Promise<void> | null>(null)
  /** Goes up on every stop, so a start still loading can tell it was abandoned. */
  const session = useRef(0)
  const turnStart = useRef(0)
  /** From a transcript until the reply has finished playing. */
  const responding = useRef(false)

  const feed = useTestFeed(SCOPE)
  const cancelFeed = feed.cancel // stable; `feed` itself changes every render
  const [testAudio, setTestAudio] = useState(false)
  const testMode = useRef(false)
  const pendingClips = useRef<ClipId[]>([])

  const sttModel = modelById(settings.sttOfflineModelId)
  const sttPath = readyPath(settings.sttOfflineModelId)
  const ttsModel = modelById(settings.ttsModelId)
  const ttsPath = readyPath(settings.ttsModelId)
  const vadModel = modelById(settings.vadModelId)
  const vadPath = readyPath(settings.vadModelId)
  const llmModel = modelById(settings.llmModelId)
  const llmPath = readyPath(settings.llmModelId)
  const ready = !!sttPath && !!ttsPath && !!vadPath

  const llmOptions = modelsOfKind('llm').map((m) => {
    const downloaded = !!readyPath(m.id)
    return {
      id: m.id,
      label: m.label,
      disabled: !downloaded,
      disabledReason: downloaded ? undefined : 'Not downloaded',
    }
  })

  /** Frees whatever is loaded. */
  const release = useCallback(async () => {
    cancelFeed()
    testMode.current = false
    pendingClips.current = []
    responding.current = false
    // Clear the refs first: a turn still running sees it was stopped and
    // leaves quietly instead of using engines that are being destroyed.
    const recogniser = stt.current
    const engine = tts.current
    const chat = llm.current
    stt.current = null
    tts.current = null
    llm.current = null
    setPhase('idle')
    setDraft('')
    if (chat) {
      // Release only once the reply in progress has returned.
      await chat.stop().catch(() => {})
      await thinking.current?.catch(() => {})
      await chat.release().catch(() => {})
    }
    await recogniser?.destroy().catch(() => {})
    await engine?.destroy().catch(() => {})
  }, [cancelFeed])

  const teardown = useCallback(async () => {
    session.current += 1
    // Loading can't be interrupted, only left to stop at the next engine.
    await loading.current
    await release()
  }, [release])

  const fail = (e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e)
    setError(msg)
    log.error(SCOPE, msg)
  }

  /**
   * Test audio plays one clip per turn, the next only once the reply has
   * finished, as a person taking turns would. Starts over when all have played.
   */
  const playNextClip = () => {
    const engine = stt.current
    if (!engine) return
    if (pendingClips.current.length === 0) {
      pendingClips.current = [...testAudioById(settings.testAudioId).clips]
    }
    const next = pendingClips.current.shift()!
    feed.play((buf, rate) => engine.feedAudio(buf, rate), [next]).catch(fail)
  }

  useEffect(() => {
    return () => {
      void teardown()
    }
  }, [teardown])

  const think = async (utterance: string): Promise<{ text: string; tokensPerSecond?: number }> => {
    const chat = llm.current
    if (!chat) return { text: `You said: ${utterance}` }
    const pending = chat.reply(utterance, setDraft)
    thinking.current = pending
    try {
      return await pending
    } finally {
      thinking.current = null
      setDraft('')
    }
  }

  /**
   * One turn, with the microphone closed throughout. Nothing on either
   * platform cancels echo, so an open mic hears the reply, the VAD cuts it into
   * an utterance, and the assistant answers itself.
   */
  const respond = async (utterance: string) => {
    const recogniser = stt.current
    const engine = tts.current
    if (!recogniser || !engine) return
    responding.current = true

    try {
      if (!testMode.current) recogniser.stopMic()

      setPhase('thinking')
      const tThink = Date.now()
      const { text: reply, tokensPerSecond } = await think(utterance)
      const thinkMs = Date.now() - tThink
      if (stt.current !== recogniser) return

      let ttfa: number | undefined
      if (reply) {
        setTurns((t) => [{ role: 'assistant', text: reply, at: Date.now() }, ...t])
        setPhase('speaking')
        const tSpeak = Date.now()

        // speakUntilDone resolves on onDone — after playback, not after generation.
        await engine.speakUntilDone(reply, {
          onAudioChunk: () => {
            ttfa = ttfa ?? Date.now() - tSpeak
          },
        })
      } else {
        // Nothing to say; speak() would reject on empty text.
        log.warn(SCOPE, 'the model returned an empty reply')
      }

      setTimings((prev) => ({
        ...prev,
        think: thinkMs,
        tokensPerSecond,
        ttfa,
        total: Date.now() - turnStart.current,
      }))
      log.event(SCOPE, `turn complete in ${Date.now() - turnStart.current} ms`)
    } catch (e) {
      // A stop mid-turn destroys the engines under it; that isn't an error.
      if (stt.current === recogniser) fail(e)
    }

    // Stopped mid-turn: there's nothing left to reopen.
    if (stt.current !== recogniser) return

    // Playback has finished, so the mic can't pick the reply up. Safe only now.
    if (!testMode.current) {
      try {
        await recogniser.startMic()
      } catch (e) {
        fail(e)
        await teardown()
        return
      }
    }
    responding.current = false
    setPhase('listening')
    if (testMode.current && pendingClips.current.length > 0) playNextClip()
  }

  const start = () => {
    if (loading.current) return
    loading.current = load().finally(() => {
      loading.current = null
    })
  }

  /** Loads the engines and starts listening. Never rejects. */
  const load = async () => {
    if (!ready || !sttModel?.type || !ttsModel?.type) return
    const mine = session.current
    const abandoned = () => session.current !== mine
    setStarting(true)
    setError(undefined)
    setTurns([])
    setTimings({})
    setLlmInfo(undefined)
    const useTest = settings.useTestAudio
    testMode.current = useTest
    setTestAudio(useTest)
    pendingClips.current = []
    responding.current = false

    try {
      if (!useTest) await ensureMicPermission()
      tts.current = await NitroTTS.create({
        modelDir: ttsPath!,
        type: ttsModel.type as TTSModelType,
        speed: settings.ttsSpeed,
        provider: settings.provider,
        numThreads: settings.numThreads,
      })
      if (abandoned()) return

      stt.current = await NitroSTT.create({
        modelDir: sttPath!,
        type: sttModel.type as STTModelType,
        language: 'en',
        provider: settings.provider,
        numThreads: settings.numThreads,
      })

      if (llmPath && llmModel) {
        const chat = await LocalChat.load(llmPath)
        llm.current = chat
        setLlmInfo({ label: llmModel.label, backend: chat.backend, loadMs: chat.loadMs })
        log.event(SCOPE, `${llmModel.label} loaded in ${chat.loadMs} ms on ${chat.backend}`)
        if (abandoned()) return
      }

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
            // Speech the VAD had already closed off before the mic stopped.
            if (responding.current) {
              log.event(SCOPE, `ignored while replying: "${text}"`)
              return
            }
            turnStart.current = Date.now()
            setTimings({ stt: undefined })
            setTurns((t) => [{ role: 'user', text, at: Date.now() }, ...t])
            log.event(SCOPE, `heard: "${text}"`)
            void respond(text)
          },
        },
        { mic: !useTest }
      )
      if (abandoned()) return

      setPhase('listening')
      log.event(SCOPE, 'assistant running')
      if (useTest) playNextClip()
    } catch (e) {
      fail(e)
      await release()
    } finally {
      setStarting(false)
    }
  }

  const phaseColor =
    phase === 'listening' ? c.speech : phase === 'speaking' ? c.accent : phase === 'thinking' ? c.warn : c.textFaint

  return (
    <Screen subtitle="Listen, think, speak — all on device.">
      <Card>
        <Row>
          <View style={{ flex: 1 }}>
            <Label>State</Label>
            <Text style={[type.title, { color: phaseColor }]}>
              {starting ? 'Loading models' : phase === 'idle' ? 'Idle' : phase[0].toUpperCase() + phase.slice(1)}
            </Text>
          </View>
          {/* What answers: fixed while running, the current pick while idle. */}
          {(phase === 'idle' ? llmPath : llmInfo) ? (
            <Badge text="Local LLM" tone={c.ok} />
          ) : (
            <Badge text="Echo, no LLM" tone={c.warn} />
          )}
        </Row>
      </Card>

      <Picker
        label="Language model"
        value={settings.llmModelId}
        options={llmOptions}
        onChange={(id) => setSetting('llmModelId', id)}
        emptyHint="None downloaded: replies echo"
      />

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
        {turns.length === 0 && !draft ? (
          <View style={{ minHeight: 80, justifyContent: 'center' }}>
            <Faint>
              {phase !== 'listening'
                ? 'Not started.'
                : !testAudio
                  ? 'Say something.'
                  : feed.feeding
                    ? feedProgressLabel(feed)
                    : 'Test audio finished.'}
            </Faint>
          </View>
        ) : (
          <View style={{ gap: s.sm, marginTop: s.sm }}>
            {draft ? (
              <View>
                <Faint>Assistant</Faint>
                <Text style={[type.body, { color: c.textFaint }]}>{draft}</Text>
              </View>
            ) : null}
            {turns.slice(0, 10).map((t) => (
              <View key={t.at + t.role}>
                <Faint>{t.role === 'user' ? 'You' : 'Assistant'}</Faint>
                <Text style={[type.body, t.role === 'assistant' && { color: c.textDim }]}>{t.text}</Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      {error ? <ErrorCard title="Could not start" error={error} /> : null}

      <AudioSourcePicker locked={phase !== 'idle' || starting} />

      <Row style={{ gap: s.sm }}>
        <Button
          title={phase === 'idle' ? 'Start' : 'Stop'}
          variant={phase === 'idle' ? 'primary' : 'danger'}
          busy={starting}
          disabled={!ready}
          onPress={phase === 'idle' ? start : teardown}
          style={{ flex: 1 }}
        />
        {phase === 'listening' && testAudio && !feed.feeding ? (
          <Button title="Play test audio" onPress={playNextClip} style={{ flex: 1 }} />
        ) : null}
      </Row>

      <Diagnostics scope={SCOPE}>
        <View style={{ gap: 2 }}>
          <Stat label="Think" value={ms(timings.think)} />
          <Stat
            label="Generation"
            value={timings.tokensPerSecond ? `${timings.tokensPerSecond.toFixed(1)} tokens/s` : '—'}
          />
          <Stat label="LLM" value={llmInfo ? `${llmInfo.backend}, loaded in ${ms(llmInfo.loadMs)}` : 'echo'} />
          <Stat label="Time to first audio" value={ms(timings.ttfa)} />
          <Stat label="Turn total" value={ms(timings.total)} />
          <Stat
            label="Input"
            value={(phase !== 'idle' ? testAudio : settings.useTestAudio) ? 'test audio' : 'microphone'}
          />
          <Stat label="Provider" value={settings.provider} />
        </View>
        <Faint>
          The microphone is closed while the assistant thinks and speaks, and reopens on onDone. Nothing cancels echo,
          so an open mic would hear the reply and the assistant would answer itself. With test audio the next clip plays
          on onDone instead.
        </Faint>
      </Diagnostics>
    </Screen>
  )
}
