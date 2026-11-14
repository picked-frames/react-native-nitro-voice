import React, { useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native'
import { c, radius, s, type } from '../theme'

// ─── Text ───────────────────────────────────────────────────────────────────

export const Title = ({ children }: { children: React.ReactNode }) => (
  <Text style={type.title}>{children}</Text>
)
export const Heading = ({ children }: { children: React.ReactNode }) => (
  <Text style={type.heading}>{children}</Text>
)
export const Label = ({ children }: { children: React.ReactNode }) => (
  <Text style={type.label}>{children}</Text>
)
export const Dim = ({ children }: { children: React.ReactNode }) => (
  <Text style={type.dim}>{children}</Text>
)
export const Faint = ({ children }: { children: React.ReactNode }) => (
  <Text style={type.faint}>{children}</Text>
)

// ─── Layout ─────────────────────────────────────────────────────────────────

export function Card({
  children,
  style,
  tone,
}: {
  children: React.ReactNode
  style?: ViewStyle
  tone?: 'default' | 'raised'
}) {
  return (
    <View
      style={[
        st.card,
        tone === 'raised' && { backgroundColor: c.surfaceAlt, borderColor: c.borderBright },
        style,
      ]}
    >
      {children}
    </View>
  )
}

export const Row = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => (
  <View style={[st.row, style]}>{children}</View>
)

export const Spacer = ({ h = s.md }: { h?: number }) => <View style={{ height: h }} />

export const Divider = () => <View style={st.divider} />

// ─── Controls ───────────────────────────────────────────────────────────────

export function Button({
  title,
  onPress,
  variant = 'default',
  disabled,
  busy,
  style,
}: {
  title: string
  onPress: () => void
  variant?: 'default' | 'primary' | 'danger' | 'ghost'
  disabled?: boolean
  busy?: boolean
  style?: ViewStyle
}) {
  const bg =
    variant === 'primary' ? c.accent : variant === 'danger' ? 'transparent' : variant === 'ghost' ? 'transparent' : c.surfaceAlt
  const fg =
    variant === 'primary' ? '#04231C' : variant === 'danger' ? c.danger : c.text
  const border =
    variant === 'primary' ? c.accent : variant === 'danger' ? c.danger : variant === 'ghost' ? 'transparent' : c.border

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        st.button,
        { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <Text style={[st.buttonText, { color: fg }]}>{title}</Text>
      )}
    </Pressable>
  )
}

export function Toggle({
  value,
  onChange,
  label,
  hint,
}: {
  value: boolean
  onChange: (v: boolean) => void
  label: string
  hint?: string
}) {
  return (
    <Pressable onPress={() => onChange(!value)} style={st.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={type.body}>{label}</Text>
        {hint ? <Faint>{hint}</Faint> : null}
      </View>
      <View style={[st.track, value && { backgroundColor: c.accentDim, borderColor: c.accent }]}>
        <View style={[st.knob, value && { backgroundColor: c.accent, alignSelf: 'flex-end' }]} />
      </View>
    </Pressable>
  )
}

/**
 * Hand-rolled rather than pulling in a slider dependency — the example already
 * needs a dev-client build, and every avoided native module is one less thing
 * that can break a build we can't test until tomorrow.
 */
export function Slider({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  label,
  format,
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  label: string
  format?: (v: number) => string
}) {
  const [width, setWidth] = useState(0)
  const widthRef = useRef(0)
  widthRef.current = width

  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step))
  const frac = max > min ? (value - min) / (max - min) : 0

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const w = widthRef.current
          if (w > 0) onChange(clamp(min + (e.nativeEvent.locationX / w) * (max - min)))
        },
        onPanResponderMove: (e) => {
          const w = widthRef.current
          if (w > 0) onChange(clamp(min + (e.nativeEvent.locationX / w) * (max - min)))
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [min, max, step]
  )

  return (
    <View style={{ paddingVertical: s.sm }}>
      <Row style={{ marginBottom: s.xs }}>
        <Text style={[type.dim, { flex: 1 }]}>{label}</Text>
        <Text style={type.metric}>{format ? format(value) : value.toFixed(2)}</Text>
      </Row>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        {...responder.panHandlers}
        style={st.sliderTrack}
      >
        <View style={[st.sliderFill, { width: `${Math.max(0, Math.min(1, frac)) * 100}%` }]} />
        <View style={[st.sliderKnob, { left: `${Math.max(0, Math.min(1, frac)) * 100}%` }]} />
      </View>
    </View>
  )
}

export function ProgressBar({ progress, tone = c.accent }: { progress: number; tone?: string }) {
  return (
    <View style={st.progressTrack}>
      <View
        style={[st.progressFill, { width: `${Math.max(0, Math.min(1, progress)) * 100}%`, backgroundColor: tone }]}
      />
    </View>
  )
}

export function Badge({ text, tone = c.textDim }: { text: string; tone?: string }) {
  return (
    <View style={[st.badge, { borderColor: tone }]}>
      <Text style={{ fontSize: 10, fontWeight: '700', color: tone, letterSpacing: 0.5 }}>{text}</Text>
    </View>
  )
}

/** A label/value pair. Values are monospaced so columns of them line up. */
export function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <Row style={st.stat}>
      <Text style={[type.dim, { flex: 1 }]}>{label}</Text>
      <Text style={[type.metric, tone ? { color: tone } : null]}>{value}</Text>
    </Row>
  )
}

// ─── Picker ─────────────────────────────────────────────────────────────────

export interface PickerOption {
  id: string
  label: string
  sublabel?: string
  disabled?: boolean
  disabledReason?: string
}

export function Picker({
  label,
  value,
  options,
  onChange,
  emptyHint,
}: {
  label: string
  value: string | undefined
  options: PickerOption[]
  onChange: (id: string) => void
  emptyHint?: string
}) {
  const [open, setOpen] = useState(false)
  const selected = options.find((o) => o.id === value)

  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={st.picker}>
        <View style={{ flex: 1 }}>
          <Label>{label}</Label>
          <Text style={[type.body, !selected && { color: c.textFaint }]} numberOfLines={1}>
            {selected?.label ?? emptyHint ?? 'Select…'}
          </Text>
          {selected?.sublabel ? <Faint>{selected.sublabel}</Faint> : null}
        </View>
        <Text style={{ color: c.textFaint, fontSize: 18 }}>⌄</Text>
      </Pressable>

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <Pressable style={st.modalBackdrop} onPress={() => setOpen(false)} />
        <View style={st.modalSheet}>
          <Row style={{ padding: s.lg, alignItems: 'center' }}>
            <Heading>{label}</Heading>
            <View style={{ flex: 1 }} />
            <Button title="Close" variant="ghost" onPress={() => setOpen(false)} />
          </Row>
          <Divider />
          <ScrollView contentContainerStyle={{ padding: s.md, paddingBottom: s.xxl }}>
            {options.length === 0 ? (
              <View style={{ padding: s.lg }}>
                <Dim>{emptyHint ?? 'Nothing available. Download a model first.'}</Dim>
              </View>
            ) : (
              options.map((o) => (
                <Pressable
                  key={o.id}
                  disabled={o.disabled}
                  onPress={() => {
                    onChange(o.id)
                    setOpen(false)
                  }}
                  style={({ pressed }) => [
                    st.option,
                    o.id === value && { borderColor: c.accent, backgroundColor: c.surfaceAlt },
                    o.disabled && { opacity: 0.4 },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={type.body}>{o.label}</Text>
                    {o.sublabel ? <Faint>{o.sublabel}</Faint> : null}
                    {o.disabled && o.disabledReason ? (
                      <Text style={[type.faint, { color: c.warn }]}>{o.disabledReason}</Text>
                    ) : null}
                  </View>
                  {o.id === value ? <Text style={{ color: c.accent }}>✓</Text> : null}
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>
    </>
  )
}

const st = StyleSheet.create({
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: s.lg,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  divider: { height: 1, backgroundColor: c.border },
  button: {
    paddingHorizontal: s.lg,
    paddingVertical: s.md - 2,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
  },
  buttonText: { fontSize: 14, fontWeight: '700' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: s.sm, gap: s.md },
  track: {
    width: 46,
    height: 27,
    borderRadius: 14,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
    padding: 2,
    justifyContent: 'center',
  },
  knob: { width: 21, height: 21, borderRadius: 11, backgroundColor: c.textFaint },
  sliderTrack: {
    height: 28,
    justifyContent: 'center',
  },
  sliderFill: {
    position: 'absolute',
    height: 4,
    borderRadius: 2,
    backgroundColor: c.accent,
  },
  sliderKnob: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: c.accent,
    marginLeft: -9,
  },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: c.surfaceAlt, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3 },
  badge: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  stat: { paddingVertical: 3 },
  picker: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.md,
    padding: s.md,
    gap: s.sm,
  },
  modalBackdrop: { flex: 1, backgroundColor: '#00000099' },
  modalSheet: {
    backgroundColor: c.bg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    maxHeight: '75%',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s.sm,
    padding: s.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: s.sm,
  },
})
