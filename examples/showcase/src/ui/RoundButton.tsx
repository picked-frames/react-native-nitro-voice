import Feather from '@expo/vector-icons/Feather'
import type { ComponentProps } from 'react'
import { SHADOW_OFFSET, SoftButton, useSoftTheme } from 'react-native-soft-ui'

interface RoundButtonProps {
  icon: ComponentProps<typeof Feather>['name']
  label: string
  onPress: () => void
  /** Diameter of the visible button, without its shadow. */
  size?: number
  /** Filled with the accent colour: the one thing to press. */
  primary?: boolean
  disabled?: boolean
  busy?: boolean
}

export function RoundButton({ icon, label, onPress, size = 48, primary, disabled, busy }: RoundButtonProps) {
  const { colorAccent, colorAccentFont, colorFont } = useSoftTheme()
  // soft-ui counts the room for the shadow as part of a button's size.
  const outer = size + SHADOW_OFFSET * 2
  return (
    <SoftButton
      width={outer}
      height={outer}
      borderRadius={size / 2}
      color={primary ? colorAccent.toString() : undefined}
      onPress={onPress}
      disabled={disabled}
      pulse={busy}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
    >
      <Feather name={icon} size={Math.round(size * 0.42)} color={primary ? colorAccentFont : colorFont.toString()} />
    </SoftButton>
  )
}
