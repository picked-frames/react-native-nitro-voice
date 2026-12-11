import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { makeStyles, radius, s, useAppTheme } from '../theme'
import { setSetting, useSettings } from '../lib/settings'
import { Divider } from './ui'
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
  const { c, type } = useAppTheme()
  const st = useSt()
  const { diagnosticsOpen } = useSettings()

  return (
    <View style={st.wrap}>
      <Pressable
        onPress={() => setSetting('diagnosticsOpen', !diagnosticsOpen)}
        accessibilityRole="button"
        accessibilityState={{ expanded: diagnosticsOpen }}
        style={({ pressed }) => [st.header, pressed && { opacity: 0.6 }]}
      >
        <Text style={[type.body, { flex: 1 }]}>Diagnostics</Text>
        <Text style={{ fontSize: 17, color: c.accent }}>{diagnosticsOpen ? 'Hide' : 'Show'}</Text>
      </Pressable>

      {diagnosticsOpen ? (
        <View style={st.body}>
          <Divider />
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

const useSt = makeStyles((c) =>
  StyleSheet.create({
    wrap: { borderRadius: radius.lg, backgroundColor: c.surface, overflow: 'hidden' },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s.lg, minHeight: 44 },
    body: { paddingHorizontal: s.lg, paddingBottom: s.md, gap: s.md },
  })
)
