import { Rest } from '@liftlog/models/blueprint-models';
import {
  RecordedCardioExercise,
  RecordedExercise,
  RecordedWeightedExercise,
  Session,
} from '@liftlog/models/session-models';
import { toDurationJSON, toInstantJson } from '@liftlog/models/storage/versions/latest';
import { CardioTimerInfo, CurrentExerciseDetails, RestTimerInfo } from '@liftlog/models/workout-worker-messages';
import { WeightUnit } from '@liftlog/models/weight';
import { Duration } from '@js-joda/core';

export function workoutUpdatedEvent(session: Session, restTimersEnabled: boolean, mixedUnit: WeightUnit) {
  return {
    type: 'WorkoutUpdatedEvent',
    workout: session.toJSON(),
    restTimerInfo: restTimersEnabled ? getTimerInfo(session) : undefined,
    cardioTimerInfo: getCardioTimerInfo(session),
    currentExerciseDetails: getCurrentExerciseDetails(session),
    totalWeightLifted: session.totalWeightLifted(mixedUnit).toJSON(),
    workoutDuration: toDurationJSON(session.duration ?? Duration.ZERO),
    autoFinishAt: toInstantJson(session.autoFinishAt?.toInstant()),
  } as const;
}

export function getCardioTimerInfo(session: Session): CardioTimerInfo | undefined {
  const running = session.runningCardioSet;
  if (!running) {
    return undefined;
  }

  const { set, exerciseIndex, setIndex } = running;
  return {
    currentBlockStartTime: toInstantJson(set.currentBlockStartTime?.toInstant()),
    // The notification anchors its clock at `currentBlockStartTime - currentDuration`, so this must
    // be the set's own banked time and not the exercise's running total.
    currentDuration: toDurationJSON(set.duration ?? Duration.ZERO),
    exerciseIndex,
    setIndex,
  };
}

export function getCurrentExerciseDetails(session: Session): CurrentExerciseDetails | undefined {
  return session.nextExercise
    ? {
        exercise: session.nextExercise.toJSON(),
        setIndex: session.nextExercise.currentSetIndex,
      }
    : undefined;
}

export function getTimerInfo(session: Session): RestTimerInfo | undefined {
  const lastExercise = session.lastExercise;
  const nextExercise = session.nextExercise;
  if (!session.restTimer || session.restTimer.isPaused || !lastExercise || !nextExercise) {
    return undefined;
  }
  if (session.runningCardioSet) {
    return undefined;
  }

  const rest = getRestWindow(lastExercise);
  if (!rest || rest.partialRest.equals(Duration.ZERO)) {
    return;
  }
  return {
    startedAt: toInstantJson(session.restTimer.startedAt.toInstant()),
    partiallyEndAt: toInstantJson(session.restTimer.startedAt.plus(rest.partialRest).toInstant()),
    endAt: toInstantJson(session.restTimer.startedAt.plus(rest.fullRest).toInstant()),
  };
}

function toRestWindow({ minRest, maxRest, failureRest }: Rest, failed: boolean) {
  return failed ? { partialRest: failureRest, fullRest: failureRest } : { partialRest: minRest, fullRest: maxRest };
}

/** Cardio configures rests per set; a weighted exercise configures rests per exercise. */
function getRestWindow(lastExercise: RecordedExercise) {
  if (lastExercise instanceof RecordedCardioExercise) {
    const rest = lastExercise.lastCompletedSet?.blueprint.restBetweenSets;
    return rest && toRestWindow(rest, lastExercise.lastSetFailed);
  }
  if (!(lastExercise instanceof RecordedWeightedExercise)) {
    return undefined;
  }

  const lastSet = lastExercise.lastRecordedSet;
  if (!lastSet?.set) {
    return { partialRest: Duration.ZERO, fullRest: Duration.ZERO };
  }

  return toRestWindow(lastExercise.blueprint.restBetweenSets, lastExercise.lastSetFailed);
}
