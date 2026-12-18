import React, { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { NitroAudio } from 'react-native-nitro-voice'
import { Screen } from '../components/Screen'
import { Diagnostics } from '../components/Diagnostics'
import { ErrorCard } from '../components/ErrorCard'
import { Button, Card, Faint, Label, ProgressBar, Stat } from '../components/ui'
import { useUnmounted } from '../lib/useUnmounted'
import { s, useAppTheme } from '../theme'
import { log } from '../lib/log'
import { ensureMicPermission } from '../lib/permissions'

const SCOPE = 'audio'

/**
 * NitroAudio with nothing attached. This is what an app would use to own the
 * recognition step itself — a cloud service, a custom model, a recording — while
 * keeping native capture. Nothing here touches the network.
 */
export function AudioTapScreen() {
  const { type } = useAppTheme()
  const [audio, setAudio] = useState<NitroAudio | null>(null)
  const [running, setRunning] = useState(false)
  const [level, setLevel] = useState(0)
  const [peak, setPeak] = useState(0)
  const [error, setError] = useState<string | undefined>()
  const frames = useRef(0)
  const samples = useRef(0)
  const [frameSize, setFrameSize] = useState(0)
  const [rate, setRate] = useState(0)

  const unmounted = useUnmounted()

  useEffect(() => {
    return () => {
      audio?.destroy()
    }
  }, [audio])

  const stop = () => {
    audio?.destroy()
    setAudio(null)
    setRunning(false)
    setLevel(0)
  }

  const start = async () => {
    setError(undefined)
    frames.current = 0
    samples.current = 0
    setPeak(0)
    try {
      await ensureMicPermission()
      const a = await NitroAudio.create({ sampleRate: 16000 })
      setRate(a.sampleRate)
      await a.start({
        onFrame: (buf) => {
          const f = new Float32Array(buf)
          frames.current += 1
          samples.current += f.length
          if (frames.current === 1) setFrameSize(f.length)
          let p = 0
          for (let i = 0; i < f.length; i += 4) {
            const x = Math.abs(f[i])
            if (x > p) p = x
          }
          setLevel(p)
          setPeak((prev) => (p > prev ? p : prev))
        },
      })
      if (unmounted.current) {
        a.destroy()
        return
      }
      setAudio(a)
      setRunning(true)
      log.event(SCOPE, `capture started at ${a.sampleRate} Hz`)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      log.error(SCOPE, msg)
    }
  }

  const seconds = rate ? samples.current / rate : 0

  return (
    <Screen subtitle="Raw capture. No recogniser, no network.">
      <Card>
        <Label>Level</Label>
        <View style={{ marginTop: s.sm, gap: s.sm }}>
          <ProgressBar progress={level} />
          <Text style={[type.metricBig]}>{(level * 100).toFixed(0)}%</Text>
        </View>
        <Faint>Peak this session: {(peak * 100).toFixed(0)}%</Faint>
      </Card>

      {error ? <ErrorCard title="Could not start capture" error={error} /> : null}

      <Button
        title={running ? 'Stop' : 'Start capture'}
        variant={running ? 'danger' : 'primary'}
        onPress={running ? stop : start}
      />

      <Diagnostics scope={SCOPE}>
        <View style={{ gap: 2 }}>
          <Stat label="Sample rate" value={rate ? `${rate} Hz` : '—'} />
          <Stat label="Frame size" value={frameSize ? `${frameSize} samples` : '—'} />
          <Stat label="Frames" value={String(frames.current)} />
          <Stat label="Audio captured" value={seconds ? `${seconds.toFixed(1)} s` : '—'} />
        </View>
      </Diagnostics>
    </Screen>
  )
}
