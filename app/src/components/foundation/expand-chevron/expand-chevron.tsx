import KeyboardArrowDownIcon from '@expo/material-symbols/keyboard_arrow_down.xml';
import KeyboardArrowUpIcon from '@expo/material-symbols/keyboard_arrow_up.xml';
import { NativeIcon } from '@/components/foundation/native-icon';
import { iconSizes, useAppTheme } from '@/hooks/useAppTheme';

export function ExpandChevron({ isExpanded }: { isExpanded: boolean }) {
  const { colors } = useAppTheme();
  return (
    <NativeIcon
      icon={isExpanded ? KeyboardArrowUpIcon : KeyboardArrowDownIcon}
      systemImage={isExpanded ? 'chevron.up' : 'chevron.down'}
      size={iconSizes.medium}
      color={colors.onSurfaceVariant}
    />
  );
}
