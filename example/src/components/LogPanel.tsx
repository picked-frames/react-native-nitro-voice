import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { c, mono, radius, s, type } from '../theme'
import { log, useLog, type LogLevel } from '../lib/log'
import { Button, Label, Row } from './ui'

const toneFor: Record<LogLevel, string> = {
  info: c.textDim,
  event: c.accent,
  warn: c.warn,
  error: c.danger,
}

const time = (at: number) => {
  const d = new Date(at)
  return `${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${String(
    d.getMilliseconds()
  ).padStart(3, '0')}`
}

/**
 * The reason you don't need Xcode or logcat open while testing on a device.
 */
export function LogPanel({ scope }: { scope?: string }) {
  const [filter, setFilter] = useState<LogLevel | 'all'>('all')
  const entries = useLog(scope).filter((e) => filter === 'all' || e.level === filter)

  return (
    <View>
      <Row style={{ gap: s.xs, marginBottom: s.sm, flexWrap: 'wrap' }}>
        <Label>Log</Label>
        <View style={{ flex: 1 }} />
        {(['all', 'event', 'warn', 'error'] as const).map((f) => (
          <Pressable
            key={f}
            onPress={() => setFilter(f)}
            style={[st.chip, filter === f && { borderColor: c.accent, backgroundColor: c.surfaceAlt }]}
          >
            <Text style={{ fontSize: 11, color: filter === f ? c.accent : c.textFaint }}>{f}</Text>
          </Pressable>
        ))}
      </Row>

      <View style={st.console}>
        {entries.length === 0 ? (
          <Text style={[type.faint, { fontFamily: mono }]}>nothing logged yet</Text>
        ) : (
          <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
            {entries.map((e) => (
              <View key={e.id} style={st.line}>
                <Text style={[st.lineText, { color: c.textFaint }]}>{time(e.at)}</Text>
                <Text style={[st.lineText, { color: toneFor[e.level], flex: 1 }]}>
                  {scope ? '' : `${e.scope} `}
                  {e.message}
                </Text>
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      <Row style={{ gap: s.sm, marginTop: s.sm }}>
        <Button title="Clear" variant="ghost" onPress={() => log.clear()} />
      </Row>
    </View>
  )
}

const st = StyleSheet.create({
  chip: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  console: {
    backgroundColor: '#070A0F',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    padding: s.sm,
    minHeight: 60,
  },
  line: { flexDirection: 'row', gap: s.sm, paddingVertical: 1 },
  lineText: { fontFamily: mono, fontSize: 11 },
})
