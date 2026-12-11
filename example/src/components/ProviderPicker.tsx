import React from 'react'
import { View } from 'react-native'
import { s } from '../theme'
import { Chips, Faint, Label, Slider } from './ui'
import { setSetting, useSettings } from '../lib/settings'

const PROVIDERS = [
  { id: 'cpu', label: 'CPU' },
  { id: 'coreml', label: 'Core ML' },
  { id: 'xnnpack', label: 'XNNPACK' },
] as const

/**
 * The union is closed on purpose — sherpa-onnx responds to unknown provider
 * strings by killing the process outright, so this is a fixed set of choices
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
        <Chips options={PROVIDERS} value={provider} onChange={(p) => setSetting('provider', p)} />
        <Faint>Core ML is iOS only; XNNPACK is Android. Others fall back to CPU.</Faint>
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
