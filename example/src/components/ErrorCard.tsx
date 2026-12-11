import React from 'react'
import { Text } from 'react-native'
import { mono, useAppTheme } from '../theme'
import { Card } from './ui'

/**
 * Init failures carry the library's directory listing — which file it looked
 * for, what it found instead. Render it verbatim and monospaced; reflowing it
 * is how you lose the useful part.
 */
export function ErrorCard({ title, error }: { title: string; error: string }) {
  const { c, type } = useAppTheme()
  return (
    <Card>
      <Text style={[type.heading, { color: c.danger }]}>{title}</Text>
      <Text selectable style={{ fontFamily: mono, fontSize: 12, color: c.textDim, marginTop: 6 }}>
        {error}
      </Text>
    </Card>
  )
}
