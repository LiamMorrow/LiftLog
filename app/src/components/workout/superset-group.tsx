import { SectionHeader } from '@/components/foundation/section-header';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { AppText } from '@/components/foundation/app-text';
import { useTranslate } from '@tolgee/react';
import { ReactNode } from 'react';
import { View } from 'react-native';

export function SupersetGroup({ children }: { children: ReactNode }) {
  const { t } = useTranslate();

  return (
    <View testID="superset-group" style={{ gap: spacing[2], marginTop: spacing[2] }}>
      <SectionHeader title={t('workout.superset.label')} />
      {children}
    </View>
  );
}

export function SupersetBadge({ label }: { label: string }) {
  const { colors } = useAppTheme();
  return (
    <View
      testID="superset-label"
      style={{
        minWidth: spacing[9],
        paddingHorizontal: spacing[2],
        paddingVertical: spacing[0.5],
        borderRadius: spacing[2],
        alignItems: 'center',
        backgroundColor: colors.tertiaryContainer,
      }}
    >
      <AppText variant="titleMedium" color="onTertiaryContainer">
        {label}
      </AppText>
    </View>
  );
}
