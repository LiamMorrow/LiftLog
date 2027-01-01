import { usePageBottomInset } from '@/components/layout/inside-tabs';
import { PageFrame } from '@/components/layout/page-frame';
import { spacing } from '@/hooks/useAppTheme';
import { useHeaderInset } from '@/hooks/useHeaderInset';
import { StyleProp, ViewStyle, Platform, type ScrollViewInstance, type ScrollViewProps } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

export interface FullHeightScrollViewProps {
  /** The sections of the page, which are spaced evenly. */
  children: React.ReactNode;
  floatingChildren?: React.ReactNode;
  scrollRef?: React.Ref<ScrollViewInstance>;
  avoidKeyboard?: boolean;
  keyboardShouldPersistTaps?: ScrollViewProps['keyboardShouldPersistTaps'];
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** Limits the content to a width that is easy to read across on a tablet. */
  narrow?: boolean;
  /** Centres the content in the space between the header and the floating children. */
  centered?: boolean;
}

export default function FullHeightScrollView({
  children,
  floatingChildren,
  scrollRef,
  avoidKeyboard,
  keyboardShouldPersistTaps,
  contentContainerStyle,
  narrow,
  centered,
}: FullHeightScrollViewProps) {
  const pageBottomInset = usePageBottomInset();
  const headerInset = useHeaderInset();
  const isInsetByIOS = Platform.OS === 'ios';
  const centeredStyle: ViewStyle | undefined = centered
    ? {
        flexGrow: 1,
        justifyContent: 'center',
        marginBottom: isInsetByIOS ? headerInset + pageBottomInset : 0,
      }
    : undefined;

  return (
    <PageFrame floatingChildren={floatingChildren} narrow={narrow}>
      {(contentStyle) => {
        const scrollViewProps = {
          contentInsetAdjustmentBehavior: 'automatic',
          keyboardShouldPersistTaps,
          contentContainerStyle: [contentStyle, { gap: spacing.sectionGap }, centeredStyle, contentContainerStyle],
        } as const;
        return avoidKeyboard ? (
          <KeyboardAwareScrollView
            // @ts-expect-error -- Scrollview keeps flitting between compat and not
            ScrollViewComponent={ScrollView}
            ref={scrollRef as never}
            {...scrollViewProps}
          >
            {children}
          </KeyboardAwareScrollView>
        ) : (
          <ScrollView ref={scrollRef} {...scrollViewProps}>
            {children}
          </ScrollView>
        );
      }}
    </PageFrame>
  );
}
