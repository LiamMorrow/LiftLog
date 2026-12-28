import { WeightedExerciseListSearcher } from '@/components/stats/weighted-exercise-list-searcher';
import { useOpenExerciseStats } from '@/hooks/useOpenExerciseStats';
import { useAppSelector } from '@/store';
import { fetchOverallStats, selectOverallView, WeightedExerciseStatistics } from '@/store/stats';
import { useTranslate } from '@tolgee/react';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';

export default function ExerciseListPage() {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const { dismiss } = useRouter();
  const openExerciseStats = useOpenExerciseStats();
  useFocusEffect(() => {
    dispatch(fetchOverallStats());
  });
  const stats = useAppSelector(selectOverallView);

  const onItemPress = (item: WeightedExerciseStatistics) => {
    dismiss();
    openExerciseStats(item.exerciseName);
  };

  return (
    <>
      <Stack.Screen options={{ title: t('stats.weighted_exercise_list.title') }} />
      <WeightedExerciseListSearcher stats={stats} onItemPress={onItemPress} />
    </>
  );
}
