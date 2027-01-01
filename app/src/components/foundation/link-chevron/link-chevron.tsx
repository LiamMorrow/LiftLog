import ChevronRightIcon from '@expo/material-symbols/chevron_right.xml';
import { NativeIcon } from '@/components/foundation/native-icon';
import { useAppTheme } from '@/hooks/useAppTheme';

export function LinkChevron() {
  const { colors } = useAppTheme();
  return (
    <NativeIcon
      icon={ChevronRightIcon}
      systemImage="chevron.right"
      size={20}
      color={colors.onSurfaceVariant}
      mirrored
    />
  );
}
