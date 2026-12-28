import { formatWeight } from '@/utils/format-weight';
import FullHeightScrollView from '@/components/layout/full-height-scroll-view';
import { Card, CardContent } from '@/components/foundation/card';
import AssignmentIcon from '@expo/material-symbols/assignment.xml';
import AvgTimeIcon from '@expo/material-symbols/avg_time.xml';
import FitnessCenterIcon from '@expo/material-symbols/fitness_center.xml';
import FunctionIcon from '@expo/material-symbols/function.xml';
import MonitorWeightIcon from '@expo/material-symbols/monitor_weight.xml';
import WeightIcon from '@expo/material-symbols/weight.xml';
import { Remote } from '@/components/foundation/remote';
import { TwoPane } from '@/components/layout/two-pane';
import { ExerciseStatistics } from '@/components/stats/exercise-statistics';
import { ExerciseListSummary } from '@/components/stats/exercise-list-summary';
import SingleValueStatisticCard from '@/components/stats/single-value-statistic-card';
import { TimePeriodSelector } from '@/components/stats/time-period-selector';
import { TileGrid } from '@/components/foundation/tile-grid';
import { TitledSection } from '@/components/foundation/titled-section';
import { StatisticLineChart } from '@/components/stats/statistic-line-chart';
import { useLoadAxis } from '@/components/stats/quantity-axis';
import { useAppTheme } from '@/hooks/useAppTheme';
import { Weight } from '@liftlog/models/weight';
import { useAppSelector } from '@/store';
import { fetchOverallStats, GranularStatisticView, selectOverallView, setOverallViewTime } from '@/store/stats';
import { formatDuration } from '@/utils/format-date';
import { useTranslate } from '@tolgee/react';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/foundation/app-text';

import { useDispatch } from 'react-redux';
import { match } from 'ts-pattern';

export default function StatsPage() {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const { exerciseName } = useLocalSearchParams<{ exerciseName?: string }>();
  useFocusEffect(() => {
    dispatch(fetchOverallStats());
  });
  const stats = useAppSelector(selectOverallView);
  const selectedExerciseName = exerciseName ?? stats.unwrapOr(undefined)?.weightedExerciseStats[0]?.exerciseName;
  return (
    <>
      <Stack.Screen
        options={{
          title: t('stats.statistics.title'),
        }}
      />
      <TwoPane
        side={<StatsOverview selectedExerciseName={selectedExerciseName} />}
        main={(isSplit) => {
          if (!isSplit) {
            return <StatsOverview />;
          }
          return selectedExerciseName ? (
            <SelectedExercise key={selectedExerciseName} exerciseName={selectedExerciseName} />
          ) : undefined;
        }}
      />
    </>
  );
}

function SelectedExercise({ exerciseName }: { exerciseName: string }) {
  return (
    <FullHeightScrollView>
      <AppText variant="titleLarge">{exerciseName}</AppText>
      <ExerciseStatistics exerciseName={exerciseName} />
    </FullHeightScrollView>
  );
}

function StatsOverview({ selectedExerciseName }: { selectedExerciseName?: string }) {
  const timePeriod = useAppSelector((x) => x.stats.overallViewTime);
  const dispatch = useDispatch();
  const stats = useAppSelector(selectOverallView);
  return (
    <FullHeightScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <TimePeriodSelector timePeriod={timePeriod} setTimePeriod={(value) => dispatch(setOverallViewTime(value))} />
      </View>
      <Remote
        value={stats}
        success={(stats) => <LoadedStats stats={stats} selectedExerciseName={selectedExerciseName} />}
      />
    </FullHeightScrollView>
  );
}

function LoadedStats({
  stats,
  selectedExerciseName,
}: {
  stats: GranularStatisticView;
  selectedExerciseName: string | undefined;
}) {
  return (
    <>
      <OverallStatsGrid stats={stats} />
      <ExerciseListSummary stats={stats} selectedExerciseName={selectedExerciseName} />
    </>
  );
}

function OverallStatsGrid({ stats }: { stats: GranularStatisticView }) {
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const loadAxis = useLoadAxis();
  const showBodyweight = useAppSelector((x) => x.settings.showBodyweight);
  const [showBodyweightGraph, setShowBodyweightGraph] = useState(false);
  const canShowBodyweightGraph = showBodyweight && stats.bodyweightStats.statistics.length > 0;
  return (
    <>
      <TitledSection title={t('stats.overview.title')}>
        <TileGrid columns={2}>
          <SingleValueStatisticCard
            title={t('stats.workouts_per_week.label')}
            value={formatWeeklyRate(stats.workoutsPerWeek)}
            icon={AssignmentIcon}
            systemImage="doc.text"
          />
          <SingleValueStatisticCard
            title={t('stats.sets_per_week.label')}
            value={formatWeeklyRate(stats.setsPerWeek)}
            icon={FunctionIcon}
            systemImage="function"
          />
          <SingleValueStatisticCard
            title={t('stats.max_weight_in_workout.label')}
            value={stats.maxWeightLiftedInAWorkout ? formatWeight(stats.maxWeightLiftedInAWorkout, 0) : '-'}
            icon={WeightIcon}
            systemImage="scalemass"
          />
          <SingleValueStatisticCard
            title={t('workout.average_length.label')}
            icon={AvgTimeIcon}
            systemImage="clock"
            value={formatDuration(stats.averageSessionLength, 'mins')}
          />
          <SingleValueStatisticCard
            title={t('stats.bodyweight_change.label')}
            icon={MonitorWeightIcon}
            systemImage="figure"
            value={<BodyweightStatValue stats={stats} />}
            onPress={canShowBodyweightGraph ? () => setShowBodyweightGraph((x) => !x) : undefined}
          />
          <SingleValueStatisticCard
            title={t('stats.heaviest_lift.label')}
            icon={FitnessCenterIcon}
            systemImage="dumbbell"
            value={
              stats.heaviestLift
                ? stats.heaviestLift.exerciseName + ' - ' + formatWeight(stats.heaviestLift.weight, 0)
                : '-'
            }
          />
        </TileGrid>
      </TitledSection>

      {showBodyweightGraph && canShowBodyweightGraph && (
        <TitledSection title={t('exercise.bodyweight.label')}>
          <Card
            style={{
              backgroundColor: colors.surfaceContainer,
            }}
          >
            <CardContent>
              <StatisticLineChart statistics={stats.bodyweightStats} axis={loadAxis} />
            </CardContent>
          </Card>
        </TitledSection>
      )}
    </>
  );
}

function formatWeeklyRate(value: number) {
  const rounded = Math.abs(value - Math.round(value)) < 0.05 ? Math.round(value).toString() : value.toFixed(1);
  return rounded;
}

function BodyweightStatValue({ stats: { bodyweightStats } }: { stats: GranularStatisticView }) {
  const showBodyweight = useAppSelector((x) => x.settings.showBodyweight);
  if (!showBodyweight) {
    return <AppText>-</AppText>;
  }
  const currentValue = bodyweightStats.currentValue;
  const earliestValue = bodyweightStats.statistics[0]?.value ?? Weight.NIL;
  const change = currentValue.minus(earliestValue);
  const changeDirection = match({
    zero: change.value.isZero(),
    positive: change.value.isPositive(),
  })
    .with({ zero: true }, () => '±')
    .with({ positive: true }, () => '+')
    .with({ positive: false }, () => '−')
    .exhaustive();

  return (
    <AppText>
      {formatWeight(currentValue, 0)} ({changeDirection}
      {formatWeight(change.abs(), 2)})
    </AppText>
  );
}
