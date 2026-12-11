import React, { useRef, useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type ViewStyle,
} from 'react-native'
import NativeSlider from '@react-native-community/slider'
import SegmentedControl from '@react-native-segmented-control/segmented-control'
import { makeStyles, radius, s, useAppTheme } from '../theme'

/*
 * Plain, platform-looking building blocks. Controls are the real native ones
 * (Switch, UISlider/SeekBar, UISegmentedControl); everything else is a grouped
 * list cell in system colours.
 */

// ─── Text ───────────────────────────────────────────────────────────────────

export function Title({ children }: { children: React.ReactNode }) {
  const { type } = useAppTheme()
  return <Text style={type.title}>{children}</Text>
}
export function Heading({ children }: { children: React.ReactNode }) {
  const { type } = useAppTheme()
  return <Text style={type.heading}>{children}</Text>
}
export function Label({ children }: { children: React.ReactNode }) {
  const { type } = useAppTheme()
  return <Text style={type.label}>{children}</Text>
}
export function Dim({ children }: { children: React.ReactNode }) {
  const { type } = useAppTheme()
  return <Text style={type.dim}>{children}</Text>
}
export function Faint({ children }: { children: React.ReactNode }) {
  const { type } = useAppTheme()
  return <Text style={type.faint}>{children}</Text>
}

// ─── Layout ─────────────────────────────────────────────────────────────────

/** A grouped-list cell. `tone` is accepted for compatibility; all cells look alike. */
export function Card({
  children,
  style,
}: {
  children: React.ReactNode
  style?: ViewStyle
  tone?: 'default' | 'raised'
}) {
  const st = useSt()
  return <View style={[st.card, style]}>{children}</View>
}

export const Row = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>
)

export const Spacer = ({ h = s.md }: { h?: number }) => <View style={{ height: h }} />

export function Divider() {
  const st = useSt()
  return <View style={st.divider} />
}

// ─── Controls ───────────────────────────────────────────────────────────────

/**
 * primary: filled with the tint. default: grey fill, tinted text.
 * danger: grey fill, red text. ghost: text only, like a plain iOS button.
 */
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
  const { c } = useAppTheme()
  const st = useSt()
  const bg = variant === 'primary' ? c.accent : variant === 'ghost' ? 'transparent' : c.fill
  const fg = variant === 'primary' ? '#FFFFFF' : variant === 'danger' ? c.danger : c.accent

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      style={({ pressed }) => [
        variant === 'ghost' ? st.ghostButton : st.button,
        { backgroundColor: bg, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 },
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

/** A settings row with the platform switch. */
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
  const { type } = useAppTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: s.md, paddingVertical: s.xs }}>
      <View style={{ flex: 1 }}>
        <Text style={type.body}>{label}</Text>
        {hint ? <Text style={type.faint}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  )
}

/** Mutually exclusive choices, as the platform segmented control. */
export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { id: T; label: string }[]
  value: T | undefined
  onChange: (id: T) => void
}) {
  const { dark } = useAppTheme()
  const index = options.findIndex((o) => o.id === value)
  return (
    <SegmentedControl
      values={options.map((o) => o.label)}
      selectedIndex={index}
      appearance={dark ? 'dark' : 'light'}
      onChange={(e) => {
        const next = options[e.nativeEvent.selectedSegmentIndex]
        if (next) onChange(next.id)
      }}
      style={{ marginTop: s.xs, marginBottom: s.xs }}
    />
  )
}

/**
 * The platform slider, with its label and current value on the row above.
 *
 * The label follows the thumb, but `onChange` fires once, when the drag ends:
 * most of these values are fixed when an engine is created, so reporting every
 * step would rebuild the engine over and over mid-drag. A change that arrives
 * outside a drag (a VoiceOver or TalkBack adjustment) is reported at once.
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
  const { c, type } = useAppTheme()
  const sliding = useRef(false)
  const [draft, setDraft] = useState<number | null>(null)
  const shown = draft ?? value
  return (
    <View style={{ paddingVertical: s.xs }}>
      <Row>
        <Text style={[type.body, { flex: 1 }]}>{label}</Text>
        <Text style={type.metric}>{format ? format(shown) : shown.toFixed(2)}</Text>
      </Row>
      <NativeSlider
        value={value}
        minimumValue={min}
        maximumValue={max}
        step={step}
        onSlidingStart={() => {
          sliding.current = true
        }}
        onValueChange={(v) => (sliding.current ? setDraft(v) : onChange(v))}
        onSlidingComplete={(v) => {
          sliding.current = false
          onChange(v)
          setDraft(null)
        }}
        minimumTrackTintColor={c.accent}
        accessibilityLabel={label}
        style={{ height: 36 }}
      />
    </View>
  )
}

export function ProgressBar({ progress, tone }: { progress: number; tone?: string }) {
  const { c } = useAppTheme()
  const st = useSt()
  return (
    <View style={st.progressTrack}>
      <View
        style={[
          st.progressFill,
          { width: `${Math.max(0, Math.min(1, progress)) * 100}%`, backgroundColor: tone ?? c.accent },
        ]}
      />
    </View>
  )
}

/** A small capsule of secondary text. */
export function Badge({ text, tone }: { text: string; tone?: string }) {
  const { c } = useAppTheme()
  const st = useSt()
  return (
    <View style={st.badge}>
      <Text style={{ fontSize: 12, color: tone ?? c.textDim }}>{text}</Text>
    </View>
  )
}

/** A label/value pair, laid out like a Settings row. Values use tabular figures. */
export function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  const { type } = useAppTheme()
  return (
    <Row style={{ paddingVertical: 4, gap: s.md }}>
      <Text style={type.body}>{label}</Text>
      {/* The value gives way, not the label: long filenames truncate in the
          middle so the role and the extension both stay readable. */}
      <Text
        style={[type.metric, { flexShrink: 1, marginLeft: 'auto', textAlign: 'right' }, tone ? { color: tone } : null]}
        numberOfLines={1}
        ellipsizeMode="middle"
      >
        {value}
      </Text>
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

/** A disclosure row that opens a native page sheet of options. */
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
  const { c, type } = useAppTheme()
  const st = useSt()
  const [open, setOpen] = useState(false)
  const selected = options.find((o) => o.id === value)
  // The empty hint says nothing is downloaded, so only show it when that's true.
  const anyAvailable = options.some((o) => !o.disabled)

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        style={({ pressed }) => [st.card, st.pickerRow, pressed && { opacity: 0.6 }]}
      >
        <Text style={type.body}>{label}</Text>
        <Text style={[type.metric, { flex: 1, textAlign: 'right' }]} numberOfLines={1}>
          {selected?.label ?? (anyAvailable ? 'Choose' : emptyHint ?? 'Choose')}
        </Text>
        <Text style={[st.chevron, { color: c.textFaint }]}>›</Text>
      </Pressable>

      <Modal
        visible={open}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setOpen(false)}
      >
        <View style={{ flex: 1, backgroundColor: c.bg }}>
          <Row style={st.sheetHeader}>
            <Text style={[type.heading, { flex: 1 }]}>{label}</Text>
            <Button title="Done" variant="ghost" onPress={() => setOpen(false)} />
          </Row>
          <ScrollView contentContainerStyle={{ padding: s.lg, paddingBottom: s.xxl }}>
            {options.length === 0 ? (
              <Text style={type.dim}>{emptyHint ?? 'Nothing available. Download a model first.'}</Text>
            ) : (
              <View style={st.group}>
                {options.map((o, i) => (
                  <Pressable
                    key={o.id}
                    disabled={o.disabled}
                    accessibilityRole="button"
                    accessibilityState={{ selected: o.id === value, disabled: o.disabled }}
                    onPress={() => {
                      onChange(o.id)
                      setOpen(false)
                    }}
                    style={({ pressed }) => [
                      st.option,
                      i > 0 && st.optionDivider,
                      o.disabled && { opacity: 0.4 },
                      pressed && { backgroundColor: c.fill },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={type.body}>{o.label}</Text>
                      {o.sublabel ? <Text style={type.faint}>{o.sublabel}</Text> : null}
                      {o.disabled && o.disabledReason ? (
                        <Text style={type.faint}>{o.disabledReason}</Text>
                      ) : null}
                    </View>
                    {o.id === value ? <Text style={{ color: c.accent, fontSize: 17 }}>✓</Text> : null}
                  </Pressable>
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>
    </>
  )
}

const useSt = makeStyles((c) =>
  StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      paddingHorizontal: s.lg,
      paddingVertical: s.md,
    },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.border },
    button: {
      paddingHorizontal: s.lg,
      borderRadius: radius.lg,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 50,
    },
    ghostButton: {
      paddingHorizontal: s.sm,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 44,
    },
    buttonText: { fontSize: 17, fontWeight: '600' },
    progressTrack: { height: 4, borderRadius: 2, backgroundColor: c.fill, overflow: 'hidden' },
    progressFill: { height: 4, borderRadius: 2 },
    badge: {
      backgroundColor: c.fill,
      borderRadius: radius.sm,
      paddingHorizontal: 6,
      paddingVertical: 2,
      alignSelf: 'flex-start',
    },
    pickerRow: { flexDirection: 'row', alignItems: 'center', gap: s.sm, minHeight: 44 },
    chevron: { fontSize: 22, marginTop: -2 },
    sheetHeader: {
      paddingHorizontal: s.lg,
      paddingTop: s.lg,
      paddingBottom: s.sm,
    },
    group: { backgroundColor: c.surface, borderRadius: radius.lg, overflow: 'hidden' },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: s.sm,
      paddingHorizontal: s.lg,
      paddingVertical: s.md,
      minHeight: 44,
    },
    optionDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
  })
)
