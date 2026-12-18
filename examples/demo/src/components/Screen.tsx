import React from 'react'
import { ScrollView, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { margin, s, useAppTheme } from '../theme'

/**
 * Body of a stack screen. The native stack header supplies the (large) title, so
 * this is just the scroll view: `contentInsetAdjustmentBehavior="automatic"` is
 * what lets the iOS large title collapse as you scroll. Everything outside a
 * card sits at the screen margin, level with that title.
 */
export function Screen({ subtitle, children }: { subtitle?: string; children: React.ReactNode }) {
  const { c, type } = useAppTheme()
  const insets = useSafeAreaInsets()

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="interactive"
      contentContainerStyle={{
        paddingHorizontal: margin,
        paddingTop: s.sm,
        gap: s.md,
        paddingBottom: insets.bottom + s.xxl,
      }}
    >
      {subtitle ? <Text style={type.faint}>{subtitle}</Text> : null}
      {children}
    </ScrollView>
  )
}
