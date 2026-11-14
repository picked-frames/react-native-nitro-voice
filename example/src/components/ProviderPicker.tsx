import React from 'react'
import { Pressable, Text, View } from 'react-native'
import { c, radius, s } from '../theme'
import { Faint, Label, Row, Slider } from './ui'
import { setSetting, useSettings } from '../lib/settings'

const PROVIDERS = ['cpu', 'coreml', 'xnnpack'] as const

/**
 * The union is closed on purpose — sherpa-onnx responds to unknown provider
 * strings by killing the process outright, so this is a fixed set of chips
 * rather than a text field.
 *
 * A provider can also silently fall back to CPU (coreml on Android, xnnpack on
 * iOS), which is why the diagnostics panel reports what was requested.
 */
export function ProviderPicker() {
  const { provider, numThreads } = useSettings()
  return (
    <View style={{ gap: s.sm }}>
      <View>
        <Label>Execution provider</Label>
        <Row style={{ gap: s.xs, marginTop: s.xs }}>
          {PROVIDERS.map((p) => (
            <Pressable
              key={p}
              onPress={() => setSetting('provider', p)}
              style={{
                paddingHorizontal: s.md,
                paddingVertical: 6,
                borderRadius: radius.sm,
                borderWidth: 1,
                borderColor: provider === p ? c.accent : c.border,
                backgroundColor: provider === p ? c.surfaceAlt : 'transparent',
              }}
            >
              <Text style={{ fontSize: 12, color: provider === p ? c.accent : c.textDim }}>{p}</Text>
            </Pressable>
          ))}
        </Row>
        <Faint>coreml is iOS only; xnnpack is Android. Others fall back to cpu.</Faint>
      </View>

      <Slider
        label="Threads"
        min={1}
        max={8}
        step={1}
        value={numThreads}
        onChange={(v) => setSetting('numThreads', Math.round(v))}
        format={(v) => String(Math.round(v))}
      />
    </View>
  )
}
