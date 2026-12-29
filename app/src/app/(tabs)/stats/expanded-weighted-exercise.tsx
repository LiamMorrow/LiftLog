import FullHeightScrollView from '@/components/layout/full-height-scroll-view';
import { ExerciseStatistics } from '@/components/stats/exercise-statistics';
import { fetchOverallStats } from '@/store/stats';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useDispatch } from 'react-redux';

export default function ExpandedExercisePage() {
  const dispatch = useDispatch();
  const { exerciseName } = useLocalSearchParams<{ exerciseName: string }>();
  const { dismissTo } = useRouter();
  useFocusEffect(() => {
    dispatch(fetchOverallStats());
  });
  useEffect(() => {
    if (!exerciseName) {
      dismissTo('/stats');
    }
  }, [exerciseName, dismissTo]);
  return (
    <FullHeightScrollView>
      <Stack.Screen
        options={{
          title: exerciseName,
        }}
      />
      <ExerciseStatistics exerciseName={exerciseName} showPeriodSelector />
    </FullHeightScrollView>
  );
}
