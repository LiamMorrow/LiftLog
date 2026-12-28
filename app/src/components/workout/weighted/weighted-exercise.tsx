import PotentialSetCounter from '@/components/workout/weighted/potential-set-counter';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { AppText } from '@/components/foundation/app-text';
import { RecordedWeightedExercise, WeightAppliesTo } from '@/models/session-models';
import { ReactNode, useState } from 'react';
import { View } from 'react-native';
import ExerciseSection from '@/components/workout/exercise-section';
import { OffsetDateTime } from '@js-joda/core';
import { Updater } from '@/utils/types';
import { useTranslate } from '@tolgee/react';
import { useAppSelector } from '@/store';

interface WeightedExerciseProps {
  recordedExercise: RecordedWeightedExercise;
  previousLineageExercise: RecordedWeightedExercise | undefined;
  deloadCaption?: string | undefined;
  toStartNext: boolean;
  isReadonly: boolean;
  showPreviousButton: boolean;
  titleLeading?: ReactNode;

  timeProvider: () => OffsetDateTime;
  updateExercise: (update: Updater<RecordedWeightedExercise>) => void;
  onEditExercise: (() => void) | undefined;
  onRemoveExercise: () => void;
  onMoveExerciseUp: (() => void) | undefined;
  onMoveExerciseDown: (() => void) | undefined;
}

export default function WeightedExercise(props: WeightedExerciseProps) {
  const { updateExercise, timeProvider } = props;
  const { recordedExercise } = props;
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const [weightEditOriginal, setWeightEditOriginal] = useState<RecordedWeightedExercise>();
  const [weightEditScope, setWeightEditScope] = useState<{ setIndex: number; applyTo: WeightAppliesTo }>();
  const showPreviousReps = useAppSelector((x) => x.settings.showPreviousRepsInWorkout);

  const setToStartNext = recordedExercise.potentialSets.findIndex((x) => !x.isComplete);

  return (
    <ExerciseSection
      recordedExercise={props.recordedExercise}
      previousLineageExercise={props.previousLineageExercise}
      toStartNext={props.toStartNext}
      isReadonly={props.isReadonly}
      showPreviousButton={props.showPreviousButton}
      titleLeading={props.titleLeading}
      updateExercise={props.updateExercise}
      onEditExercise={props.onEditExercise}
      onRemoveExercise={props.onRemoveExercise}
      onMoveExerciseUp={props.onMoveExerciseUp}
      onMoveExerciseDown={props.onMoveExerciseDown}
    >
      {props.deloadCaption ? (
        <AppText variant="bodySmall" style={{ color: colors.onSurfaceVariant, marginBottom: spacing[2] }}>
          {props.deloadCaption}
        </AppText>
      ) : undefined}
      <View style={{ flexDirection: 'row', gap: spacing[2], flexWrap: 'wrap' }}>
        {recordedExercise.potentialSets.map((set, index) => (
          <PotentialSetCounter
            isReadonly={props.isReadonly}
            key={index}
            repsTarget={recordedExercise.repsTargetForSet(index)}
            onTap={() => {
              const time = timeProvider();
              updateExercise((ex) => ex.withCycledRepCount(index, time));
            }}
            previousRepCount={
              showPreviousReps ? props.previousLineageExercise?.potentialSets[index]?.set?.repsCompleted : undefined
            }
            onUpdateReps={(reps) => {
              const time = timeProvider();
              updateExercise((ex) => ex.withRepCount(index, reps, time));
            }}
            editorSubtitle={t('exercise.set_of_exercise.label', {
              exercise: recordedExercise.blueprint.name,
              number: index + 1,
            })}
            onBeginWeightEdit={() => setWeightEditOriginal(recordedExercise)}
            onWeightEditScopeChange={(applyTo) =>
              setWeightEditScope((current) =>
                applyTo ? { setIndex: index, applyTo } : current?.setIndex === index ? undefined : current,
              )
            }
            weightHighlighted={
              !!weightEditScope &&
              (weightEditScope.applyTo === 'allSets' ||
                (weightEditScope.applyTo === 'thisSet' && weightEditScope.setIndex === index) ||
                (weightEditScope.applyTo === 'uncompletedSets' &&
                  !(weightEditOriginal ?? recordedExercise).potentialSets[index]?.set))
            }
            onUpdateWeight={(w, applyTo) =>
              updateExercise((ex) => ex.withWeightOver(weightEditOriginal ?? ex, index, w, applyTo))
            }
            set={set}
            hasRemainingSets={recordedExercise.potentialSets.some((s) => !s.set)}
            toStartNext={props.toStartNext && setToStartNext === index && !props.isReadonly}
            resistance={recordedExercise.blueprint.resistance}
            trackPower={recordedExercise.blueprint.trackPower}
            powerPlaceholder={recordedExercise.latestRecordedPower}
            onUpdatePower={(power) => updateExercise((ex) => ex.withPower(index, power))}
            weightIncrement={recordedExercise.blueprint.weightIncrement}
          />
        ))}
      </View>
    </ExerciseSection>
  );
}
