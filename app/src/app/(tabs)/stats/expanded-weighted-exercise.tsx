import FullHeightScrollView from '@/components/layout/full-height-scroll-view';
import { ExerciseStatistics } from '@/components/stats/exercise-statistics';
import { TimePeriodSelector } from '@/components/stats/time-period-selector';
import { useAppSelector } from '@/store';
import { fetchOverallStats, setOverallViewTime } from '@/store/stats';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useDispatch } from 'react-redux';

export default function ExpandedExercisePage() {
  const dispatch = useDispatch();
  const timePeriod = useAppSelector((x) => x.stats.overallViewTime);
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
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <TimePeriodSelector timePeriod={timePeriod} setTimePeriod={(value) => dispatch(setOverallViewTime(value))} />
      </View>
      <ExerciseStatistics exerciseName={exerciseName} />
    </FullHeightScrollView>
  );
}
