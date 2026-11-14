import React from 'react'
import { Text } from 'react-native'
import { c, mono } from '../theme'
import { Card, Label } from './ui'

/**
 * Init failures carry the library's directory listing — which file it looked
 * for, what it found instead. Render it verbatim and monospaced; reflowing it
 * is how you lose the useful part.
 */
export function ErrorCard({ title, error }: { title: string; error: string }) {
  return (
    <Card style={{ borderColor: c.danger }}>
      <Label>{title}</Label>
      <Text style={{ fontFamily: mono, fontSize: 11, color: c.danger, marginTop: 6 }}>{error}</Text>
    </Card>
  )
}
