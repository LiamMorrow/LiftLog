import {
  RecordedCardioExercise,
  RecordedCardioExerciseSet,
  RecordedExercise,
  RecordedWeightedExercise,
  Session,
} from '@liftlog/models/session-models';
import { Updater } from '@/utils/types';
import WeightedExercise from '@/components/workout/weighted/weighted-exercise';
import { CardioExercise } from '@/components/workout/cardio/cardio-exercise';
import { SupersetBadge } from '@/components/workout/superset-group';
import { getSessionExerciseEditorHref } from '@/components/workout/session-exercise-editor';
import { showSnackbar } from '@/store/app';
import { LocalDate, LocalTime, OffsetDateTime, ZoneId } from '@js-joda/core';
import { useTranslate } from '@tolgee/react';
import { useRouter } from 'expo-router';
import { memo } from 'react';
import { useDispatch } from 'react-redux';
import { match, P } from 'ts-pattern';

export type SessionUpdater = (update: (session: Session) => Session) => void;

// Both the set's own tiles and the docked clock write through here, so a set earns its rest
// whichever way it was filled in.
export function updateCardioSet(
  updateSession: SessionUpdater,
  exerciseIndex: number,
  setIndex: number,
  update: Updater<RecordedCardioExerciseSet>,
) {
  const now = OffsetDateTime.now();
  updateSession((s) => {
    const before = s.cardioSetAt(exerciseIndex, setIndex);
    const updated = s.withCardioSet(exerciseIndex, setIndex, update, now);
    const set = updated.cardioSetAt(exerciseIndex, setIndex);
    if (!set?.earnsRest(before)) {
      return updated;
    }
    // A timed set records its completion when the timer first saves, which is about when it started.
    return updated.withRestTimerAt(set.isCompletelyFilled ? now : updated.lastExercise?.latestTime);
  });
}

interface SessionExerciseProps {
  exercise: RecordedExercise;
  index: number;
  exerciseCount: number;
  supersetLabel: string | undefined;
  toStartNext: boolean;
  isReadonly: boolean;
  isActiveWorkout: boolean;
  editableSessionId: string | undefined;
  sessionDate: LocalDate;
  /** Only for a session being edited after the fact, where new sets are stamped from its last one. */
  lastCompletedAt: OffsetDateTime | undefined;
  previousLineageExercise: RecordedExercise | undefined;
  /** For a deload, what the plan would normally have asked for. */
  deloadCaption?: string | undefined;
  updateSession: SessionUpdater;
}

// Memoised by hand: the list is built in a loop, which the compiler does not memoise per item, and a change
// to one set would otherwise re-render every exercise in the workout.
export const SessionExercise = memo(function SessionExercise(props: SessionExerciseProps) {
  const { index, updateSession, editableSessionId, isReadonly } = props;
  const { push } = useRouter();
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const titleLeading = props.supersetLabel && <SupersetBadge label={props.supersetLabel} />;
  const onEditExercise = editableSessionId
    ? () => push(getSessionExerciseEditorHref(editableSessionId, index))
    : undefined;
  const onRemoveExercise = () => {
    const removedExercise = props.exercise;
    updateSession((s) => s.withRemovedExercise(index));
    dispatch(
      showSnackbar({
        text: t('exercise.removed.message', { name: removedExercise.blueprint.name }),
        action: t('generic.undo.button'),
        onAction: () => updateSession((s) => s.withInsertedExercise(index, removedExercise)),
      }),
    );
  };
  const onMoveExerciseUp =
    !isReadonly && index > 0 ? () => updateSession((s) => s.withExerciseMovedUp(index)) : undefined;
  const onMoveExerciseDown =
    !isReadonly && index < props.exerciseCount - 1
      ? () => updateSession((s) => s.withExerciseMovedDown(index))
      : undefined;

  return match(props.exercise)
    .with(P.instanceOf(RecordedWeightedExercise), (exercise) => (
      <WeightedExercise
        titleLeading={titleLeading}
        timeProvider={() =>
          props.isActiveWorkout
            ? OffsetDateTime.now()
            : (props.lastCompletedAt ??
              props.sessionDate.atTime(LocalTime.now()).atZone(ZoneId.systemDefault()).toOffsetDateTime())
        }
        recordedExercise={exercise}
        toStartNext={props.toStartNext}
        updateExercise={(update) =>
          updateSession((s) => {
            const updated = s.withExercise(index, update(s.recordedExercises[index] as RecordedWeightedExercise));
            return updated.hasSameLatestCompletion(s)
              ? updated
              : updated.withRestTimerAt(updated.lastExercise?.latestTime);
          })
        }
        onEditExercise={onEditExercise}
        onRemoveExercise={onRemoveExercise}
        onMoveExerciseUp={onMoveExerciseUp}
        onMoveExerciseDown={onMoveExerciseDown}
        isReadonly={isReadonly}
        showPreviousButton={props.isActiveWorkout}
        previousLineageExercise={props.previousLineageExercise as RecordedWeightedExercise | undefined}
        deloadCaption={props.deloadCaption}
      />
    ))
    .with(P.instanceOf(RecordedCardioExercise), (exercise) => (
      <CardioExercise
        titleLeading={titleLeading}
        recordedExercise={exercise}
        updateExercise={(update) =>
          updateSession((s) => s.withExercise(index, update(s.recordedExercises[index] as RecordedCardioExercise)))
        }
        updateSet={(setIndex, update) => updateCardioSet(updateSession, index, setIndex, update)}
        onStartTimer={(setIndex) =>
          updateSession((s) => s.withCardioTimerStarted(index, setIndex, OffsetDateTime.now()))
        }
        toStartNext={props.toStartNext}
        onEditExercise={onEditExercise}
        onRemoveExercise={onRemoveExercise}
        onMoveExerciseUp={onMoveExerciseUp}
        onMoveExerciseDown={onMoveExerciseDown}
        isReadonly={isReadonly}
        showPreviousButton={props.isActiveWorkout}
        previousLineageExercise={props.previousLineageExercise as RecordedCardioExercise | undefined}
      />
    ))
    .exhaustive();
});
