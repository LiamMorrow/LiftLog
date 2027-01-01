import { spacing } from '@/hooks/useAppTheme';
import { useIsTabletWindow } from '@/hooks/useWindowLayout';
import { type ViewStyle } from 'react-native';

const narrowPageMaxWidth = 640;

/** The side margins of a page. A narrow page keeps rows short enough to read across on a tablet. */
export function usePageWidthStyle({ narrow }: { narrow: boolean | undefined }): ViewStyle {
  const isTablet = useIsTabletWindow();
  return {
    width: '100%',
    maxWidth: narrow && isTablet ? narrowPageMaxWidth : undefined,
    alignSelf: 'center',
    paddingHorizontal: spacing.pageHorizontalMargin,
  };
}
