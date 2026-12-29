import { formatWeight } from '@/utils/format-weight';
import { Card, CardContent } from '@/components/foundation/card';
import { Remote } from '@/components/foundation/remote';
import { RepsBarChart } from '@/components/stats/reps-bar-chart';
import AnchorIcon from '@expo/material-symbols/anchor.xml';
import BarChartIcon from '@expo/material-symbols/bar_chart.xml';
import FitnessCenterIcon from '@expo/material-symbols/fitness_center.xml';
import FunctionIcon from '@expo/material-symbols/function.xml';
import WeightIcon from '@expo/material-symbols/weight.xml';
import SingleValueStatisticCard from '@/components/stats/single-value-statistic-card';
import { TileGrid } from '@/components/foundation/tile-grid';
import { SectionHeader } from '@/components/foundation/section-header';
import { StatsOverviewHeader } from '@/components/stats/stats-overview-header';
import { TitledSection } from '@/components/foundation/titled-section';
import { StatisticBarChart } from '@/components/stats/statistic-bar-chart';
import { StatisticLineChart } from '@/components/stats/statistic-line-chart';
import { useLoadAxis, useRepsAxis } from '@/components/stats/quantity-axis';
import { spacing } from '@/hooks/useAppTheme';
import { useAppSelectorWithArg } from '@/store';
import { selectExerciseView, WeightedExerciseStatistics } from '@/store/stats';
import { T, useTranslate } from '@tolgee/react';
import { ReactNode } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/foundation/app-text';

export function ExerciseStatistics({
  exerciseName,
  showPeriodSelector,
}: {
  exerciseName: string;
  showPeriodSelector?: boolean;
}) {
  const { t } = useTranslate();
  const stats = useAppSelectorWithArg(selectExerciseView, exerciseName);
  const title = t('stats.exercise.overview.title');
  return (
    <View style={{ gap: spacing[2] }}>
      {showPeriodSelector ? <StatsOverviewHeader title={title} /> : <SectionHeader title={title} />}
      <Remote value={stats} success={(stats) => <LoadedStats stats={stats} />} />
    </View>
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
  return (
    <View style={{ gap: spacing.sectionGap }}>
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
  return (
    <TitledSection title={props.title}>
      <Card>
        <CardContent>{props.children}</CardContent>
      </Card>
    </TitledSection>
  );
}

function OverallStatsGrid({ stats }: { stats: WeightedExerciseStatistics }) {
  const { t } = useTranslate();
  const usualRepRange = getUsualRepRange(stats);
  const repsAxis = useRepsAxis();
  const onReps = stats.primary === 'reps';
  return (
    <TileGrid columns={2}>
      <SingleValueStatisticCard
        title={t('stats.exercise.sets_per_week.label')}
        icon={FunctionIcon}
        systemImage="function"
        value={formatWeeklyRate(stats.setsPerWeek)}
      />
      <SingleValueStatisticCard
        title={onReps ? t('stats.exercise.current_reps.label') : t('stats.exercise.current_weight.label')}
        icon={onReps ? BarChartIcon : WeightIcon}
        systemImage={onReps ? 'chart.bar' : 'scalemass'}
        value={onReps ? repsAxis.format(stats.series.reps.currentValue) : formatWeight(stats.series.load.currentValue)}
      />
      <SingleValueStatisticCard
        title={onReps ? t('stats.exercise.max_reps.label') : t('stats.exercise.max_weight.label')}
        icon={FitnessCenterIcon}
        systemImage="dumbbell"
        value={onReps ? repsAxis.format(stats.series.reps.maxValue) : formatWeight(stats.series.load.maxValue)}
      />
      {onReps ? (
        <SingleValueStatisticCard
          title={t('stats.exercise.total_reps.label')}
          icon={AnchorIcon}
          systemImage="sum"
          value={repsAxis.format(stats.series.reps.totalValue)}
        />
      ) : (
        <SingleValueStatisticCard
          title={t('stats.exercise.total_lifted.label')}
          icon={AnchorIcon}
          systemImage="sum"
          value={formatWeight(stats.totalVolumeStatistics.totalValue, 0)}
        />
      )}
      {/* A 1RM needs a load and a rep count, which a reps-only exercise doesn't have. */}
      {onReps ? undefined : (
        <SingleValueStatisticCard
          title={t('stats.exercise.estimated_1rm.label')}
          icon={FunctionIcon}
          systemImage="function"
          value={formatWeight(stats.max1RMPerSessionStatistics.currentValue, 0)}
        />
      )}
      <SingleValueStatisticCard
        title={t('stats.exercise.usual_rep_range.label')}
        icon={BarChartIcon}
        systemImage="chart.bar"
        value={usualRepRange}
      />
    </TileGrid>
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
