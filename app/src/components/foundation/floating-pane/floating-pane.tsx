import { ReactNode } from 'react';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { useIsLandscape } from '@/hooks/useWindowLayout';
import { Platform, View } from 'react-native';
import { GlassBackground } from '@/components/foundation/glass-background';
import { useIsPinned } from '@/components/layout/pinned-pane';
import { floatingShadowStyle } from '@/components/foundation/floating-shadow';
import { withAlpha } from '@/utils/color';

const barRadius = spacing[5];

interface FloatingPaneProps {
  children: ReactNode;
  testID?: string;
}

/** The glass bar that floats above a workout's page actions, or a plain card when the bar is pinned above a pane. */
export function FloatingPane({ children, testID }: FloatingPaneProps) {
  const { colors } = useAppTheme();
  const isLandscape = useIsLandscape();
  const isPinned = useIsPinned();

  return (
    // Nothing clips the bar, so news shown in it, such as a cheer's emoji, can rise out of it. On iOS the glass
    // rounds itself and the lift comes from a wrapper; Android paints and lifts the bar itself.
    <View
      style={[
        {
          alignSelf: isLandscape && !isPinned ? 'flex-end' : 'stretch',
          // Separates the bar from the action floating above it, which the shared gap alone leaves too tight.
          marginTop: spacing[2],
        },
        Platform.OS === 'ios' && !isPinned ? floatingShadowStyle : undefined,
      ]}
    >
      <View
        testID={testID}
        style={[
          {
            borderRadius: barRadius,
            paddingVertical: spacing[2],
            paddingLeft: spacing[4],
            paddingRight: spacing[2],
            gap: spacing[1],
          },
          isPinned ? { backgroundColor: colors.surfaceContainerHigh } : undefined,
          Platform.OS === 'android' && !isPinned
            ? {
                backgroundColor: colors.surfaceContainerHigh,
                borderColor: colors.outlineVariant,
                borderWidth: 1,
                elevation: 2,
              }
            : undefined,
        ]}
      >
        {Platform.OS === 'ios' && !isPinned ? (
          <GlassBackground
            radius={barRadius}
            color={colors.surfaceContainerHigh}
            tintColor={withAlpha(colors.surfaceContainerHigh, 0.75)}
          />
        ) : undefined}
        {children}
      </View>
    </View>
  );
}
