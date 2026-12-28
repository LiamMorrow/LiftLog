import { formatWeight } from '@/utils/format-weight';
import { NativeIcon } from '@/components/foundation/native-icon';
import ChevronRightIcon from '@expo/material-symbols/chevron_right.xml';
import TouchableRipple from '@/components/foundation/touchable-ripple';
import { spacing } from '@/hooks/useAppTheme';
import { WeightedExerciseStatistics } from '@/store/stats';
import { useTranslate } from '@tolgee/react';
import { View } from 'react-native';
import { AppText } from '@/components/foundation/app-text';

export function WeightedExerciseStatSummary({
  exerciseStats,
  onPress,
}: {
  exerciseStats: WeightedExerciseStatistics;
  onPress: (item: WeightedExerciseStatistics) => void;
}) {
  const { t } = useTranslate();
  return (
    <TouchableRipple onPress={() => onPress(exerciseStats)}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          padding: spacing[4],
          gap: spacing[2],
        }}
      >
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMedium">{exerciseStats.exerciseName}</AppText>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
            }}
          >
            <AppText variant="bodySmall">
              {t('stats.exercise.total_lifted.label')}:{' '}
              {formatWeight(exerciseStats.totalVolumeStatistics.totalValue, 0)}
            </AppText>
            <AppText variant="bodySmall">
              {t('stats.exercise.1rm_progress.title')}:{' '}
              {formatWeight(exerciseStats.max1RMPerSessionStatistics.currentValue, 0)}
            </AppText>
          </View>
        </View>
        <NativeIcon icon={ChevronRightIcon} systemImage="chevron.right" size={24} />
      </View>
    </TouchableRipple>
  );
}
