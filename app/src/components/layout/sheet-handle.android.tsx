import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { View } from 'react-native';

const handleVerticalPadding = 22;

export function SheetHandle() {
  const { colors } = useAppTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: handleVerticalPadding }}>
      <View
        style={{
          width: spacing[8],
          height: spacing[1],
          borderRadius: spacing[1] / 2,
          backgroundColor: colors.onSurfaceVariant,
        }}
      />
    </View>
  );
}
