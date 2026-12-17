import React, { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { makeStyles, mono, radius, s, useAppTheme, type Colors } from '../theme'
import { log, useLog, type LogLevel } from '../lib/log'
import { Button, Chips, Label, Row } from './ui'

const toneFor = (c: Colors): Record<LogLevel, string> => ({
  info: c.textDim,
  event: c.accent,
  warn: c.warn,
  error: c.danger,
})

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'event', label: 'Events' },
  { id: 'warn', label: 'Warnings' },
  { id: 'error', label: 'Errors' },
] as const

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
  const { c } = useAppTheme()
  const st = useSt()
  const tones = toneFor(c)
  const [filter, setFilter] = useState<LogLevel | 'all'>('all')
  const entries = useLog(scope).filter((e) => filter === 'all' || e.level === filter)

  return (
    <View style={{ gap: s.sm }}>
      <Row>
        <View style={{ flex: 1 }}>
          <Label>Log</Label>
        </View>
        <Button title="Clear" variant="ghost" onPress={() => log.clear()} />
      </Row>
      <Chips options={FILTERS} value={filter} onChange={setFilter} />

      <View style={st.console}>
        {entries.length === 0 ? (
          <Text style={[st.lineText, { color: c.textFaint }]}>Nothing logged yet.</Text>
        ) : (
          <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
            {entries.map((e) => (
              <View key={e.id} style={st.line}>
                <Text style={[st.lineText, { color: c.textFaint }]}>{time(e.at)}</Text>
                <Text selectable style={[st.lineText, { color: tones[e.level], flex: 1 }]}>
                  {scope ? '' : `${e.scope} `}
                  {e.message}
                </Text>
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  )
}

const useSt = makeStyles((c) =>
  StyleSheet.create({
    console: {
      backgroundColor: c.fill,
      borderRadius: radius.md,
      padding: s.sm,
      minHeight: 60,
    },
    line: { flexDirection: 'row', gap: s.sm, paddingVertical: 1 },
    lineText: { fontFamily: mono, fontSize: 11 },
  })
)
