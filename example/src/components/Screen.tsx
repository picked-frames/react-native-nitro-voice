import React from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { c, s } from '../theme'
import { Dim, Title } from './ui'

export function Screen({
  title,
  subtitle,
  children,
  scroll = true,
}: {
  title: string
  subtitle?: string
  children: React.ReactNode
  scroll?: boolean
}) {
  const insets = useSafeAreaInsets()
  const Body = scroll ? ScrollView : View

  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      <View style={st.header}>
        <Title>{title}</Title>
        {subtitle ? <Dim>{subtitle}</Dim> : null}
      </View>
      <Body
        style={{ flex: 1 }}
        contentContainerStyle={scroll ? { padding: s.lg, paddingTop: 0, gap: s.md, paddingBottom: s.xxl } : undefined}
      >
        {children}
      </Body>
    </View>
  )
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  header: { paddingHorizontal: s.lg, paddingTop: s.md, paddingBottom: s.md, gap: 2 },
})
