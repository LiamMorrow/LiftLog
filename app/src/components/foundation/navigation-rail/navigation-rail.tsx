import { useRipple } from './use-ripple';
import { AppText } from '@/components/foundation/app-text';
import { NativeIcon, type NativeIconProps } from '@/components/foundation/native-icon';
import { iconSizes, spacing, useAppTheme } from '@/hooks/useAppTheme';
import { navigationRailWidth, useIsShortWindow } from '@/hooks/useWindowLayout';
import { withAlpha } from '@/utils/color';
import { useEffect, useState } from 'react';
import { Animated, I18nManager, StyleSheet, TouchableNativeFeedback, useAnimatedValue, View } from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const itemVerticalSpace = 6;
const shortItemVerticalSpace = 2;
const indicatorWidth = spacing[14];
const indicatorHeight = spacing[8];
const iconSize = iconSizes.large;
const badgeSize = spacing[4];
const stateLayerOpacity = 0.1;
const maxPressDuration = 60_000;

/** Android draws a grey box around a focused view, unless the view's background is a ripple. */
const withoutAndroidFocusBox = TouchableNativeFeedback.Ripple('transparent', false);

const indicatorSpring = { stiffness: 1400, damping: 67.3, mass: 1, useNativeDriver: true };
const fadeSpring = { stiffness: 1600, damping: 80, mass: 1, useNativeDriver: true };

type RailIcon = Pick<NativeIconProps, 'icon' | 'systemImage'>;

export interface NavigationRailItem {
  key: string;
  label: string;
  icon: RailIcon;
  selectedIcon: RailIcon;
  isSelected: boolean;
  badge?: string;
  onPress: () => void;
}

/** Material's collapsed navigation rail: https://m3.material.io/components/navigation-rail/specs */
export function NavigationRail({ items }: { items: NavigationRailItem[] }) {
  const insets = useSafeAreaInsets();

  return (
    <View
      accessibilityRole="tablist"
      style={{
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingStart: I18nManager.isRTL ? insets.right : insets.left,
      }}
    >
      <ScrollView
        style={{ width: navigationRailWidth }}
        contentContainerStyle={styles.items}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
      >
        {items.map(({ key, ...item }) => (
          <RailItem key={key} {...item} />
        ))}
      </ScrollView>
    </View>
  );
}

function RailItem({ label, icon, selectedIcon, isSelected, badge, onPress }: Omit<NavigationRailItem, 'key'>) {
  const { colors } = useAppTheme();
  const isShort = useIsShortWindow();
  const verticalSpace = isShort ? shortItemVerticalSpace : itemVerticalSpace;
  const [isFocused, setIsFocused] = useState(false);
  const ripple = useRipple({ width: indicatorWidth, height: indicatorHeight });
  const indicatorProgress = useAnimatedValue(isSelected ? 1 : 0);
  const selectedOpacity = useAnimatedValue(isSelected ? 1 : 0);
  const stateLayerColor = withAlpha(colors.onSecondaryContainer, stateLayerOpacity);

  const tap = Gesture.Tap()
    .runOnJS(true)
    .maxDuration(maxPressDuration)
    .onBegin(({ x, y }) => ripple.start(x - (navigationRailWidth - indicatorWidth) / 2, y - verticalSpace))
    .onStart(() => onPress())
    .onFinalize(() => ripple.end());

  useEffect(() => {
    const toValue = isSelected ? 1 : 0;
    Animated.parallel([
      Animated.spring(indicatorProgress, { ...indicatorSpring, toValue }),
      Animated.spring(selectedOpacity, { ...fadeSpring, toValue }),
    ]).start();
  }, [isSelected, indicatorProgress, selectedOpacity]);

  return (
    <GestureDetector gesture={tap}>
      <View
        accessible
        focusable
        accessibilityRole="tab"
        accessibilityState={{ selected: isSelected }}
        accessibilityLabel={badge ? `${label}, ${badge}` : label}
        onClick={onPress}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        nativeBackgroundAndroid={withoutAndroidFocusBox}
        style={[styles.item, { paddingVertical: verticalSpace }]}
      >
        <View style={styles.indicator}>
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              styles.pill,
              {
                backgroundColor: colors.secondaryContainer,
                opacity: selectedOpacity,
                transform: [{ scaleX: indicatorProgress.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
              },
            ]}
          />
          <View style={[StyleSheet.absoluteFill, styles.pill]}>
            <Animated.View style={[ripple.style, { backgroundColor: stateLayerColor }]} />
            {isFocused && <View style={[StyleSheet.absoluteFill, { backgroundColor: stateLayerColor }]} />}
          </View>
          <View style={styles.icon}>
            <Animated.View style={{ opacity: Animated.subtract(1, selectedOpacity) }}>
              <NativeIcon {...icon} size={iconSize} color={colors.onSurfaceVariant} />
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: selectedOpacity }]}>
              <NativeIcon {...selectedIcon} size={iconSize} color={colors.onSecondaryContainer} />
            </Animated.View>
            {badge ? (
              <View style={[styles.badge, { backgroundColor: colors.error }]}>
                <AppText variant="labelSmall" color="onError">
                  {badge}
                </AppText>
              </View>
            ) : undefined}
          </View>
        </View>
        <AppText variant="labelMedium" color={isSelected ? 'secondary' : 'onSurfaceVariant'} style={styles.label}>
          {label}
        </AppText>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  items: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: spacing[1],
  },
  item: {
    alignItems: 'center',
    gap: spacing[1],
  },
  indicator: {
    width: indicatorWidth,
    height: indicatorHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    borderRadius: indicatorHeight / 2,
    overflow: 'hidden',
  },
  icon: {
    width: iconSize,
    height: iconSize,
  },
  label: {
    textAlign: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    start: 12,
    minWidth: badgeSize,
    minHeight: badgeSize,
    borderRadius: badgeSize / 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[1],
  },
});
