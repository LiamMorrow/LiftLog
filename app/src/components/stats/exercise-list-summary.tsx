import { NativeButton } from '@/components/foundation/native-button';
import { SegmentedList } from '@/components/foundation/segmented-list';
import { TitledSection } from '@/components/foundation/titled-section';
import { WeightedExerciseStatSummary } from '@/components/stats/weighted-exercise-stat-summary';
import { flushTextButton } from '@/components/foundation/native-button/flush-text-button';
import { useOpenExerciseStats } from '@/hooks/useOpenExerciseStats';
import { GranularStatisticView } from '@/store/stats';
import { useTranslate } from '@tolgee/react';
import { useRouter } from 'expo-router';
import Enumerable from 'linq';

export function ExerciseListSummary(props: { stats: GranularStatisticView; selectedExerciseName?: string }) {
  const { push } = useRouter();
  const openExerciseStats = useOpenExerciseStats();
  const { t } = useTranslate();
  const topWeightedExercises = Enumerable.from(props.stats.weightedExerciseStats).take(5).toArray();
  return (
    <TitledSection
      title={t('stats.weighted_exercise_list.title')}
      trailing={
        <NativeButton
          variant="text"
          style={flushTextButton()}
          label={t('stats.see_more.button')}
          onPress={() => push('/stats/exercise-list')}
        />
      }
    >
      <SegmentedList
        items={topWeightedExercises}
        renderItem={(item) => (
          <WeightedExerciseStatSummary
            onPress={() => openExerciseStats(item.exerciseName)}
            exerciseStats={item}
            isSelected={item.exerciseName === props.selectedExerciseName}
          />
        )}
      />
    </TitledSection>
  );
}
