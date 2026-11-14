import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { c, radius, s, type } from '../theme'
import { setSetting, useSettings } from '../lib/settings'
import { Divider, Label } from './ui'
import { LogPanel } from './LogPanel'

/**
 * Every screen carries one of these. Collapsed, the app reads as a demo;
 * expanded, it's a test rig. That's the compromise that lets one app be both
 * without turning into a wall of debug controls.
 */
export function Diagnostics({
  children,
  scope,
}: {
  children?: React.ReactNode
  scope?: string
}) {
  const { diagnosticsOpen } = useSettings()

  return (
    <View style={st.wrap}>
      <Pressable
        onPress={() => setSetting('diagnosticsOpen', !diagnosticsOpen)}
        style={st.header}
      >
        <Text style={{ color: c.textFaint, fontSize: 12 }}>{diagnosticsOpen ? '▾' : '▸'}</Text>
        <Label>Diagnostics</Label>
        <View style={{ flex: 1 }} />
        {!diagnosticsOpen ? <Text style={type.faint}>tap to expand</Text> : null}
      </Pressable>

      {diagnosticsOpen ? (
        <View style={st.body}>
          {children ? (
            <>
              {children}
              <Divider />
            </>
          ) : null}
          <LogPanel scope={scope} />
        </View>
      ) : null}
    </View>
  )
}

const st = StyleSheet.create({
  wrap: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.lg,
    backgroundColor: c.surface,
    overflow: 'hidden',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: s.sm, padding: s.md },
  body: { padding: s.md, paddingTop: 0, gap: s.md },
})
