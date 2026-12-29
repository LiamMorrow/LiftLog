import { usePageBottomInset } from '@/components/layout/inside-tabs';
import { usePageWidthStyle } from '@/components/layout/page-width';
import { SideSafeArea } from '@/components/layout/side-safe-area';
import { spacing } from '@/hooks/useAppTheme';
import { type ReactNode, useState } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';

interface PageFrameProps {
  /** Stay in view over the bottom of the page while the content scrolls. */
  floatingChildren?: ReactNode;
  /** Limits the content to a width that is easy to read across on a tablet. */
  narrow?: boolean;
  /** Fills the page with one scroll container, which has to give `contentStyle` to its content. */
  children: (contentStyle: ViewStyle) => ReactNode;
}

/** Owns the margins of a scrolling page, and keeps the content clear of the window's insets and the floating children. */
export function PageFrame({ floatingChildren, narrow, children }: PageFrameProps) {
  const [floatingHeight, setFloatingHeight] = useState(0);
  const pageBottomInset = usePageBottomInset();
  const pageWidthStyle = usePageWidthStyle({ narrow });
  const isInsetByIOS = Platform.OS === 'ios';

  return (
    <SideSafeArea>
      {children({
        ...pageWidthStyle,
        paddingTop: spacing.pageVerticalMargin,
        paddingBottom: spacing.sectionGap + floatingHeight + (isInsetByIOS ? 0 : pageBottomInset),
      })}
      {floatingChildren ? (
        <View
          onLayout={(event) => setFloatingHeight(event.nativeEvent.layout.height)}
          style={{ position: 'absolute', bottom: pageBottomInset, left: 0, right: 0 }}
        >
          {floatingChildren}
        </View>
      ) : undefined}
    </SideSafeArea>
  );
}
