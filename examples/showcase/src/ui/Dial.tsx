import { Canvas, Circle, DashPathEffect, Group, Path, Shadow, Skia, vec } from '@shopify/react-native-skia'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import {
  cancelAnimation,
  Easing,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import {
  INNER_SHADOW_BLUR,
  INNER_SHADOW_LENGTH,
  resolveLightVector,
  useSoftTheme,
  withOpacity,
} from 'react-native-soft-ui'
import type { Phase } from '../assistant/assistant'
import { level } from '../assistant/level'
import { RoundButton } from './RoundButton'

const SIZE = 196
const CENTER = SIZE / 2
const WELL_RADIUS = 92
const TICK_RADIUS = 79
const TICK_LENGTH = 11
const TICK_WIDTH = 2.5
const TICKS = 60
const BUTTON = 112

/** Half a turn from the top, clockwise or counter-clockwise, so both halves light up evenly. */
const halfRing = (sweep: 180 | -180) =>
  Skia.PathBuilder.Make()
    .addArc(
      { x: CENTER - TICK_RADIUS, y: CENTER - TICK_RADIUS, width: TICK_RADIUS * 2, height: TICK_RADIUS * 2 },
      -90,
      sweep
    )
    .build()
const right = halfRing(180)
const left = halfRing(-180)
const pitch = (2 * Math.PI * TICK_RADIUS) / TICKS
const dashes = [TICK_WIDTH, pitch - TICK_WIDTH]

const BUTTONS = {
  idle: { icon: 'mic', label: 'Talk' },
  starting: { icon: 'mic', label: 'Getting ready' },
  listening: { icon: 'mic', label: 'Stop listening' },
  thinking: { icon: 'square', label: 'Stop this reply' },
  speaking: { icon: 'square', label: 'Stop speaking' },
} as const

/**
 * A soft-ui button set in a well, with a ring of marks that shows how loud the
 * current voice is: yours, then the assistant's. While it thinks, a short
 * stretch of the ring goes round instead.
 */
export function Dial({ phase, onPress }: { phase: Phase; onPress: () => void }) {
  const { colorRoot, colorDark, colorLight, colorFont, colorAccent, lightFromDirection } = useSoftTheme()
  const { dx, dy } = resolveLightVector(lightFromDirection)
  const reducedMotion = useReducedMotion()
  const busy = phase === 'thinking' || phase === 'starting'

  const turning = useSharedValue(0)
  useEffect(() => {
    if (busy && !reducedMotion) {
      turning.value = 0
      turning.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.linear }), -1)
    }
    return () => {
      cancelAnimation(turning)
      turning.value = 0
    }
  }, [busy, reducedMotion, turning])

  const busyAmount = useSharedValue(busy ? 1 : 0)
  useEffect(() => {
    busyAmount.value = withTiming(busy ? 1 : 0, { duration: 250 })
  }, [busy, busyAmount])

  const lit = useDerivedValue(() => Math.max(level.value, busyAmount.value * 0.14))
  const rotation = useDerivedValue(() => [{ rotate: turning.value * 2 * Math.PI }])

  return (
    <View style={styles.dial}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Circle cx={CENTER} cy={CENTER} r={WELL_RADIUS} color={colorRoot}>
          <Shadow
            dx={-dx * INNER_SHADOW_LENGTH}
            dy={-dy * INNER_SHADOW_LENGTH}
            blur={INNER_SHADOW_BLUR}
            color={colorDark}
            inner
          />
          <Shadow
            dx={dx * INNER_SHADOW_LENGTH}
            dy={dy * INNER_SHADOW_LENGTH}
            blur={INNER_SHADOW_BLUR}
            color={colorLight}
            inner
          />
        </Circle>
        <Group style="stroke" strokeWidth={TICK_LENGTH}>
          {/* Half a mark in, so the two halves share the marks at the top and bottom. */}
          <DashPathEffect intervals={dashes} phase={TICK_WIDTH / 2} />
          <Group color={withOpacity(colorFont.toString(), 0.16)}>
            <Path path={right} />
            <Path path={left} />
          </Group>
          <Group color={colorAccent} transform={rotation} origin={vec(CENTER, CENTER)}>
            <Path path={right} start={0} end={lit} />
            <Path path={left} start={0} end={lit} />
          </Group>
        </Group>
      </Canvas>
      <RoundButton {...BUTTONS[phase]} size={BUTTON} onPress={onPress} disabled={phase === 'starting'} />
    </View>
  )
}

const styles = StyleSheet.create({
  dial: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
})
