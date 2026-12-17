import React from 'react'
import { View } from 'react-native'
import { s } from '../theme'
import { Card, Chips, Faint, Toggle } from './ui'
import { setSetting, useSettings } from '../lib/settings'
import { TEST_AUDIO, clipTranscript, testAudioById } from '../lib/testAudio'

/**
 * Microphone or bundled test audio. Locked while a session is running, since
 * the choice is made when it starts.
 */
export function AudioSourcePicker({ locked }: { locked?: boolean }) {
  const { useTestAudio, testAudioId } = useSettings()
  const selected = testAudioById(testAudioId)

  return (
    <Card>
      <View pointerEvents={locked ? 'none' : 'auto'} style={locked ? { opacity: 0.5 } : undefined}>
        <Toggle
          label="Use test audio"
          hint="Feed a bundled recording instead of the microphone."
          value={useTestAudio}
          onChange={(v) => setSetting('useTestAudio', v)}
        />
        {useTestAudio ? (
          <View style={{ gap: s.xs }}>
            <Chips options={TEST_AUDIO} value={selected.id} onChange={(id) => setSetting('testAudioId', id)} />
            <Faint>{selected.detail}</Faint>
            {selected.clips.map((id) => (
              <Faint key={id}>“{clipTranscript(id)}”</Faint>
            ))}
          </View>
        ) : null}
      </View>
    </Card>
  )
}
