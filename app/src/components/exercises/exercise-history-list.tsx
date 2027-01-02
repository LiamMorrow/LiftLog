import { formatWeight } from '@/utils/format-weight';
import EmptyInfo from '@/components/foundation/empty-info';
import { NativeIcon } from '@/components/foundation/native-icon';
import NotesIcon from '@expo/material-symbols/sticky_note_2.xml';
import { SegmentedListItem } from '@/components/foundation/segmented-list';
import { AppText } from '@/components/foundation/app-text';
import WeightFormat from '@/components/foundation/weight-format';
import { usePageBottomInset } from '@/components/layout/inside-tabs';
import { usePageWidthStyle } from '@/components/layout/page-width';
import { RepsStrip } from '@/components/workout/reps-strip';
import { iconSizes, spacing, useAppTheme } from '@/hooks/useAppTheme';
import { useFormatDate } from '@/hooks/useFormatDate';
import {
  RecordedCardioExercise,
  RecordedCardioExerciseSet,
  RecordedExercise,
  RecordedWeightedExercise,
} from '@liftlog/models/session-models';
import { consecutiveRuns } from '@/utils/consecutive-runs';
import { formatDistance } from '@/utils/distance';
import { formatDuration } from '@/utils/format-duration';
import { localeDisplayFormatBigNumber } from '@/utils/locale-bignumber';
import { LocalDate } from '@js-joda/core';
import { T, useTranslate } from '@tolgee/react';
import { LegendList } from '@legendapp/list/react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { match, P } from 'ts-pattern';

type HistoryItem = { kind: 'month'; month: LocalDate } | { kind: 'exercise'; exercise: RecordedExercise };

function withMonthHeaders(exercises: RecordedExercise[]): HistoryItem[] {
  const items: HistoryItem[] = [];
  let month: LocalDate | undefined;
  for (const exercise of exercises) {
    const exerciseMonth = exercise.latestTime?.toLocalDate().withDayOfMonth(1);
    if (exerciseMonth && !exerciseMonth.equals(month)) {
      items.push({ kind: 'month', month: exerciseMonth });
      month = exerciseMonth;
    }
    items.push({ kind: 'exercise', exercise });
  }
  return items;
}

export function ExerciseHistoryList(props: { title: string; subtitle?: string; exercises: RecordedExercise[] }) {
  const pageWidthStyle = usePageWidthStyle({ narrow: true });
  const pageBottomInset = usePageBottomInset();
  const items = withMonthHeaders(props.exercises);
  const stickyHeaderIndices = items.flatMap((item, index) => (item.kind === 'month' ? [index] : []));

  return (
    <View style={{ flex: 1 }}>
      <View style={pageWidthStyle}>
        <AppText variant="titleLarge" numberOfLines={1}>
          {props.title}
        </AppText>
        {props.subtitle ? (
          <AppText variant="bodySmall" color="onSurfaceVariant">
            {props.subtitle}
          </AppText>
        ) : undefined}
      </View>
      <LegendList
        testID="exercise-history-list"
        data={items}
        nestedScrollEnabled
        stickyHeaderIndices={stickyHeaderIndices}
        estimatedItemSize={64}
        getItemType={(item) => item.kind}
        keyExtractor={(item, index) =>
          item.kind === 'month' ? `month-${item.month.toString()}` : `${item.exercise.latestTime?.toString()}-${index}`
        }
        contentContainerStyle={{
          ...pageWidthStyle,
          paddingTop: spacing[2],
          paddingBottom: spacing.sectionGap + pageBottomInset,
        }}
        renderItem={({ item, index }) =>
          item.kind === 'month' ? (
            <MonthHeader month={item.month} />
          ) : (
            <ExerciseHistoryRow
              exercise={item.exercise}
              isFirst={items[index - 1]?.kind !== 'exercise'}
              isLast={items[index + 1]?.kind !== 'exercise'}
            />
          )
        }
        ListEmptyComponent={
          <View style={{ paddingVertical: spacing[4] }}>
            <EmptyInfo>
              <T keyName="exercise.never_done_before.message" />
            </EmptyInfo>
          </View>
        }
      />
    </View>
  );
}

function MonthHeader(props: { month: LocalDate }) {
  const { colors } = useAppTheme();
  const formatDate = useFormatDate();
  return (
    <AppText
      variant="labelLarge"
      color="onSurfaceVariant"
      style={{ backgroundColor: colors.pageBackground, paddingTop: spacing[3], paddingBottom: spacing[1] }}
    >
      {formatDate(props.month, { month: 'long', year: 'numeric' })}
    </AppText>
  );
}

function ExerciseHistoryRow(props: { exercise: RecordedExercise; isFirst: boolean; isLast: boolean }) {
  const { exercise } = props;
  const date = exercise.latestTime?.toLocalDate();

  return (
    <View style={{ paddingTop: props.isFirst ? 0 : spacing[0.5] }}>
      <SegmentedListItem isFirst={props.isFirst} isLast={props.isLast}>
        <View style={{ gap: spacing[2], paddingVertical: spacing[2], paddingHorizontal: spacing[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] }}>
            <HistoryDate date={date} />
            <View style={{ flex: 1, paddingTop: spacing[1] }}>
              {match(exercise)
                .with(P.instanceOf(RecordedWeightedExercise), (exercise) => <WeightedRuns exercise={exercise} />)
                .with(P.instanceOf(RecordedCardioExercise), (exercise) => <CardioSets exercise={exercise} />)
                .exhaustive()}
            </View>
          </View>
          {exercise.notes ? <HistoryNotes notes={exercise.notes} /> : undefined}
        </View>
      </SegmentedListItem>
    </View>
  );
}

function HistoryDate(props: { date: LocalDate | undefined }) {
  const formatDate = useFormatDate();
  return (
    <View style={{ width: spacing[10] }}>
      {props.date && (
        <>
          <AppText variant="titleMedium" style={{ fontVariant: ['tabular-nums'] }}>
            {formatDate(props.date, { day: 'numeric' })}
          </AppText>
          <AppText variant="bodySmall" color="onSurfaceVariant">
            {formatDate(props.date, { weekday: 'short' })}
          </AppText>
        </>
      )}
    </View>
  );
}

function WeightedRuns(props: { exercise: RecordedWeightedExercise }) {
  const { exercise } = props;
  const showsWeight = exercise.blueprint.resistance !== 'none';
  const sets = exercise.potentialSets.map((set) => ({
    weight: set.weight,
    label: set.set?.repsCompleted.toString() ?? '-',
    isDone: !!set.set,
  }));
  const runs = consecutiveRuns(sets, (previous, next) => !showsWeight || previous.weight.equals(next.weight));

  return (
    <View style={{ gap: spacing[2], alignItems: 'flex-end' }}>
      {runs.map((run, index) => (
        <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
          {showsWeight && (
            <WeightFormat
              weight={run[0]!.weight}
              usesBodyweight={exercise.blueprint.resistance === 'bodyweight'}
              variant="titleMedium"
            />
          )}
          <RepsStrip style={{ flexShrink: 1, justifyContent: 'flex-end' }} sets={run} />
        </View>
      ))}
    </View>
  );
}

function CardioSets(props: { exercise: RecordedCardioExercise }) {
  return (
    <View style={{ gap: spacing[1] }}>
      {props.exercise.sets.map((set, index) => (
        <CardioSetValues key={index} set={set} />
      ))}
    </View>
  );
}

/** Only the values this set's blueprint tracks -- an untracked field was never a number the user chose. */
function CardioSetValues(props: { set: RecordedCardioExerciseSet }) {
  const { set } = props;
  const { t } = useTranslate();
  const { blueprint } = set;

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing[3], rowGap: spacing[1] }}>
      {set.tracksDuration && (
        <CardioValue value={set.duration && formatDuration(set.duration)} label={t('generic.time.label')} />
      )}
      {set.tracksDistance && (
        <CardioValue value={set.distance && formatDistance(set.distance)} label={t('exercise.distance.label')} />
      )}
      {blueprint.trackIncline && (
        <CardioValue
          value={set.incline && localeDisplayFormatBigNumber(set.incline)}
          label={t('exercise.incline.label')}
        />
      )}
      {blueprint.trackResistance && (
        <CardioValue
          value={set.resistance && localeDisplayFormatBigNumber(set.resistance)}
          label={t('exercise.resistance.label')}
        />
      )}
      {blueprint.trackWeight && (
        <CardioValue value={set.weight && formatWeight(set.weight)} label={t('weight.weight.label')} />
      )}
      {blueprint.trackSteps && <CardioValue value={set.steps?.toString()} label={t('exercise.steps.label')} />}
    </View>
  );
}

function CardioValue(props: { value: string | undefined; label: string }) {
  return (
    <AppText variant="labelLarge" style={{ fontVariant: ['tabular-nums'] }}>
      {props.value ?? '-'}{' '}
      <AppText variant="bodySmall" color="onSurfaceVariant">
        {props.label}
      </AppText>
    </AppText>
  );
}

function HistoryNotes(props: { notes: string }) {
  const { colors } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  return (
    <Pressable
      onPress={() => setExpanded(!expanded)}
      style={{ flexDirection: 'row', gap: spacing[2], alignItems: 'flex-start' }}
    >
      <NativeIcon
        icon={NotesIcon}
        systemImage="text.alignleft"
        size={iconSizes.xSmall}
        color={colors.onSurfaceVariant}
      />
      <AppText
        variant="bodySmall"
        color="onSurfaceVariant"
        numberOfLines={expanded ? undefined : 2}
        style={{ flex: 1 }}
      >
        {props.notes}
      </AppText>
    </Pressable>
  );
}
