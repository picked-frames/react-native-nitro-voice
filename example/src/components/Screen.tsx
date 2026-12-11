import React, { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Animated, Text, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { s, useAppTheme } from '../theme'

const PageTitleContext = createContext('')

/** Supplies each screen's `title` option to `useCollapsingTitle`; see App.tsx. */
export const PageTitleProvider = PageTitleContext.Provider

/**
 * The screen's title, drawn as the first line of its content.
 *
 * UIKit puts its large title at the navigation bar's layout margin (16–20 pt),
 * which React Native can't move, while everything else here sits at 32 pt,
 * inside the grouped cells. Drawing the title in the content keeps it level
 * with the rest. The bar's small title fades in once this one has scrolled
 * under it, as the native large title's does.
 *
 * Spread `scrollProps` on an `Animated.ScrollView` and render `heading` first.
 */
export function useCollapsingTitle() {
  const title = useContext(PageTitleContext)
  const navigation = useNavigation()
  const { type } = useAppTheme()
  const scrollY = useRef(new Animated.Value(0)).current
  const [bottom, setBottom] = useState(0)

  useLayoutEffect(() => {
    const opacity =
      bottom > 0
        ? scrollY.interpolate({ inputRange: [bottom - 8, bottom], outputRange: [0, 1], extrapolate: 'clamp' })
        : 0
    navigation.setOptions({
      headerTitle: () => (
        <Animated.Text numberOfLines={1} style={[type.barTitle, { opacity }]}>
          {title}
        </Animated.Text>
      ),
    })
  }, [navigation, scrollY, bottom, title, type])

  const scrollProps = useMemo(
    () => ({
      onScroll: Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true }),
      scrollEventThrottle: 16,
    }),
    [scrollY]
  )

  const heading = title ? (
    <Text
      accessibilityRole="header"
      // One line, like the native large title; long ones shrink rather than wrap.
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      style={[type.largeTitle, { paddingHorizontal: s.lg }]}
      onLayout={(e) => setBottom(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}
    >
      {title}
    </Text>
  ) : null

  return { heading, scrollProps }
}

/** Body of a stack screen: its title, an optional subtitle, then the content. */
export function Screen({ subtitle, children }: { subtitle?: string; children: React.ReactNode }) {
  const { c, type } = useAppTheme()
  const insets = useSafeAreaInsets()
  const { heading, scrollProps } = useCollapsingTitle()

  return (
    <Animated.ScrollView
      {...scrollProps}
      style={{ flex: 1, backgroundColor: c.bg }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="interactive"
      contentContainerStyle={{
        padding: s.lg,
        paddingTop: s.sm,
        gap: s.md,
        paddingBottom: insets.bottom + s.xxl,
      }}
    >
      <View style={{ gap: s.xs }}>
        {heading}
        {subtitle ? <Text style={[type.faint, { paddingHorizontal: s.lg }]}>{subtitle}</Text> : null}
      </View>
      {children}
    </Animated.ScrollView>
  )
}
