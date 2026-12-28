import FullHeightScrollView from '@/components/layout/full-height-scroll-view';
import { Card, CardContent } from '@/components/foundation/card';
import { Remote } from '@/components/foundation/remote';
import { RepsBarChart } from '@/components/stats/reps-bar-chart';
import AnchorIcon from '@expo/material-symbols/anchor.xml';
import BarChartIcon from '@expo/material-symbols/bar_chart.xml';
import FitnessCenterIcon from '@expo/material-symbols/fitness_center.xml';
import FunctionIcon from '@expo/material-symbols/function.xml';
import WeightIcon from '@expo/material-symbols/weight.xml';
import SingleValueStatisticCard from '@/components/stats/single-value-statistic-card';
import { SingleValueStatisticsGrid } from '@/components/stats/single-value-statistics-grid';
import { TimePeriodSelector } from '@/components/stats/time-period-selector';
import { TitledSection } from '@/components/foundation/titled-section';
import { StatisticBarChart } from '@/components/stats/statistic-bar-chart';
import { StatisticLineChart } from '@/components/stats/statistic-line-chart';
import { useLoadAxis, usePowerAxis, useRepsAxis } from '@/components/stats/quantity-axis';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { useAppSelector, useAppSelectorWithArg } from '@/store';
import { fetchOverallStats, selectExerciseView, setOverallViewTime, WeightedExerciseStatistics } from '@/store/stats';
import { T, useTranslate } from '@tolgee/react';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ReactNode, useEffect } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/foundation/app-text';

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
  const stats = useAppSelectorWithArg(selectExerciseView, exerciseName);
  return (
    <FullHeightScrollView contentContainerStyle={{ gap: spacing[2] }}>
      <Stack.Screen
        options={{
          title: exerciseName,
        }}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingRight: spacing[2] }}>
        <TimePeriodSelector timePeriod={timePeriod} setTimePeriod={(value) => dispatch(setOverallViewTime(value))} />
      </View>
      <Remote value={stats} success={(stats) => <LoadedStats stats={stats} />} />
    </FullHeightScrollView>
  );
}

function LoadedStats({ stats }: { stats: WeightedExerciseStatistics | undefined }) {
  return stats ? (
    <LoadedStatsFilled stats={stats} />
  ) : (
    <AppText>
      <T keyName="stats.no_data.message" />
    </AppText>
  );
}

function LoadedStatsFilled({ stats }: { stats: WeightedExerciseStatistics }) {
  const { t } = useTranslate();
  const loadAxis = useLoadAxis();
  const repsAxis = useRepsAxis();
  const powerAxis = usePowerAxis();
  return (
    <View style={{ gap: spacing[4] }}>
      <OverallStatsGrid stats={stats} />
      {stats.primary === 'reps' ? (
        <StatCardWithTitle title={t('stats.exercise.max_reps.title')}>
          <StatisticLineChart statistics={stats.series.reps} axis={repsAxis} />
        </StatCardWithTitle>
      ) : (
        <StatCardWithTitle title={t('stats.exercise.max_weight.title')}>
          <StatisticLineChart statistics={stats.series.load} axis={loadAxis} />
        </StatCardWithTitle>
      )}
      {stats.maxPowerPerSessionStatistics && (
        <StatCardWithTitle title={t('stats.exercise.max_power.title')}>
          <StatisticLineChart statistics={stats.maxPowerPerSessionStatistics} axis={powerAxis} />
        </StatCardWithTitle>
      )}
      {/* 1RM and volume both need a load and a rep count, so a reps-only exercise has neither. */}
      {stats.primary === 'load' && (
        <>
          <StatCardWithTitle title={t('stats.exercise.1rm_progress.title')}>
            <StatisticLineChart statistics={stats.max1RMPerSessionStatistics} axis={loadAxis} />
          </StatCardWithTitle>
          <StatCardWithTitle title={t('stats.exercise.volume_per_workout.title')}>
            <StatisticBarChart statistics={stats.totalVolumeStatistics} axis={loadAxis} />
          </StatCardWithTitle>
        </>
      )}
      <StatCardWithTitle title={t('stats.exercise.reps_breakdown.title')}>
        <RepsBarChart statistics={stats.repsStatistics} />
        <AppText style={{ textAlign: 'center' }}>{t('stats.exercise.reps_breakdown_sets_x_axis.label')}</AppText>
      </StatCardWithTitle>
    </View>
  );
}

function StatCardWithTitle(props: { title: string; children: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <TitledSection title={props.title} style={{ marginHorizontal: spacing.pageHorizontalMargin }}>
      <Card
        style={{
          backgroundColor: colors.surfaceContainer,
        }}
      >
        <CardContent style={{ paddingVertical: spacing[8] }}>{props.children}</CardContent>
      </Card>
    </TitledSection>
  );
}

function OverallStatsGrid({ stats }: { stats: WeightedExerciseStatistics }) {
  const { t } = useTranslate();
  const usualRepRange = getUsualRepRange(stats);
  const repsAxis = useRepsAxis();
  const onReps = stats.primary === 'reps';
  // The grid lays each child out as its own cell, so this has to stay a flat list.
  return (
    <TitledSection
      title={t('stats.exercise.overview.title')}
      style={{ marginHorizontal: spacing.pageHorizontalMargin }}
    >
      <SingleValueStatisticsGrid>
        {[
          <SingleValueStatisticCard
            key="sets-per-week"
            title={t('stats.exercise.sets_per_week.label')}
            icon={FunctionIcon}
            systemImage="function"
            value={formatWeeklyRate(stats.setsPerWeek)}
          />,
          <SingleValueStatisticCard
            key="current"
            title={onReps ? t('stats.exercise.current_reps.label') : t('stats.exercise.current_weight.label')}
            icon={onReps ? BarChartIcon : WeightIcon}
            systemImage={onReps ? 'chart.bar' : 'scalemass'}
            value={
              onReps
                ? repsAxis.format(stats.series.reps.currentValue)
                : stats.series.load.currentValue.shortLocaleFormat()
            }
          />,
          <SingleValueStatisticCard
            key="max"
            title={onReps ? t('stats.exercise.max_reps.label') : t('stats.exercise.max_weight.label')}
            icon={FitnessCenterIcon}
            systemImage="dumbbell"
            value={
              onReps ? repsAxis.format(stats.series.reps.maxValue) : stats.series.load.maxValue.shortLocaleFormat()
            }
          />,
          onReps ? (
            <SingleValueStatisticCard
              key="total"
              title={t('stats.exercise.total_reps.label')}
              icon={AnchorIcon}
              systemImage="sum"
              value={repsAxis.format(stats.series.reps.totalValue)}
            />
          ) : (
            <SingleValueStatisticCard
              key="total"
              title={t('stats.exercise.total_lifted.label')}
              icon={AnchorIcon}
              systemImage="sum"
              value={stats.totalVolumeStatistics.totalValue.shortLocaleFormat(0)}
            />
          ),
          // A 1RM needs a load and a rep count, so a reps-only exercise has none to offer.
          ...(onReps
            ? []
            : [
                <SingleValueStatisticCard
                  key="1rm"
                  title={t('stats.exercise.estimated_1rm.label')}
                  icon={FunctionIcon}
                  systemImage="function"
                  value={stats.max1RMPerSessionStatistics.currentValue.shortLocaleFormat(0)}
                />,
              ]),
          <SingleValueStatisticCard
            key="rep-range"
            title={t('stats.exercise.usual_rep_range.label')}
            icon={BarChartIcon}
            systemImage="chart.bar"
            value={usualRepRange}
          />,
        ]}
      </SingleValueStatisticsGrid>
    </TitledSection>
  );
}

function formatWeeklyRate(value: number) {
  return Math.abs(value - Math.round(value)) < 0.05 ? Math.round(value).toString() : value.toFixed(1);
}

function getUsualRepRange(stats: WeightedExerciseStatistics) {
  const breakdown = Object.entries(stats.repsStatistics.breakdown)
    .map(([reps, { numberOfSets }]) => ({
      reps: Number(reps),
      numberOfSets,
    }))
    .sort((a, b) => a.reps - b.reps);

  const totalSets = breakdown.reduce((sum, entry) => sum + entry.numberOfSets, 0);
  if (!totalSets) {
    return '-';
  }

  const lowerBound = getPercentileRepCount(breakdown, totalSets, 0.1);
  const upperBound = getPercentileRepCount(breakdown, totalSets, 0.9);
  return `${lowerBound}-${upperBound}`;
}

function getPercentileRepCount(
  breakdown: { reps: number; numberOfSets: number }[],
  totalSets: number,
  percentile: number,
) {
  const target = Math.ceil(totalSets * percentile);
  let cumulativeSets = 0;

  for (const entry of breakdown) {
    cumulativeSets += entry.numberOfSets;
    if (cumulativeSets >= target) {
      return entry.reps.toString();
    }
  }

  return breakdown.at(-1)?.reps.toString() ?? '-';
}
