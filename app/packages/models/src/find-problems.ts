import type { Duration } from '@js-joda/core';
import BigNumber from 'bignumber.js';
import type {
  CardioExerciseSetBlueprint,
  Distance,
  ExerciseBlueprint,
  ProgramBlueprint,
  ProgressionRule,
  RepsTarget,
  Rest,
} from './blueprint-models';
import type { RecordedCardioExerciseSet, RecordedExercise, PotentialSet, Session } from './session-models';
import type { Weight } from './weight';

export interface Problem {
  /** Such as `recordedExercises[0].potentialSets[2].weight`. */
  path: string;
  message: string;
}

const MinYear = 1900;
const MaxYear = 2100;
const MaxReps = 1000;
const MaxKilograms = 2000;

/** Finds values that the app's editors would not produce, such as negative reps. */
export function findSessionProblems(session: Session): Problem[] {
  return [
    ...findYearProblems('date', session.date),
    ...findYearProblems('finishedAt', session.finishedAt),
    ...findWeightProblems('bodyweight', session.bodyweight),
    ...findNegativeProblems('bodyweight', session.bodyweight?.value),
    ...findListProblems('recordedExercises', session.recordedExercises, findRecordedExerciseProblems),
  ];
}

/** Finds values that the app's editors would not produce, such as a target of 0 reps. */
export function findProgramProblems(program: ProgramBlueprint): Problem[] {
  return [
    ...findYearProblems('lastEdited', program.lastEdited),
    ...findListProblems('sessions', program.sessions, (path, session) =>
      findListProblems(`${path}.exercises`, session.exercises, findExerciseProblems),
    ),
  ];
}

function findRecordedExerciseProblems(path: string, exercise: RecordedExercise): Problem[] {
  return [
    ...findExerciseProblems(`${path}.blueprint`, exercise.blueprint),
    ...(exercise.type === 'RecordedCardioExercise'
      ? findListProblems(`${path}.sets`, exercise.sets, findCardioSetProblems)
      : findListProblems(`${path}.potentialSets`, exercise.potentialSets, findPotentialSetProblems)),
  ];
}

function findExerciseProblems(path: string, exercise: ExerciseBlueprint): Problem[] {
  if (exercise.type === 'CardioExerciseBlueprint') {
    return findListProblems(`${path}.sets`, exercise.sets, findCardioSetBlueprintProblems);
  }
  return [
    ...findListProblems(`${path}.plannedSets`, exercise.plannedSets, (setPath, { reps }) =>
      findRepsTargetProblems(`${setPath}.reps`, reps),
    ),
    ...findRestProblems(`${path}.restBetweenSets`, exercise.restBetweenSets),
    ...findListProblems(`${path}.progression`, exercise.progression, findProgressionProblems),
  ];
}

function findPotentialSetProblems(path: string, { target, weight, set }: PotentialSet): Problem[] {
  return [
    ...findRepsTargetProblems(`${path}.target.reps`, target),
    ...findWeightProblems(`${path}.weight`, weight),
    ...findNegativeProblems(`${path}.set.repsCompleted`, set?.repsCompleted),
    ...findRepsLimitProblems(`${path}.set.repsCompleted`, set?.repsCompleted),
    ...findYearProblems(`${path}.set.completionDateTime`, set?.completionDateTime),
  ];
}

function findCardioSetProblems(path: string, set: RecordedCardioExerciseSet): Problem[] {
  return [
    ...findCardioSetBlueprintProblems(`${path}.blueprint`, set.blueprint),
    ...findYearProblems(`${path}.completionDateTime`, set.completionDateTime),
    ...findDurationProblems(`${path}.duration`, set.duration),
    ...findDistanceProblems(`${path}.distance`, set.distance),
    ...findNegativeProblems(`${path}.resistance`, set.resistance),
    ...findWeightProblems(`${path}.weight`, set.weight),
    ...findNegativeProblems(`${path}.steps`, set.steps),
  ];
}

function findCardioSetBlueprintProblems(path: string, set: CardioExerciseSetBlueprint): Problem[] {
  const { target, restBetweenSets } = set;
  return [
    ...(target.type === 'time'
      ? findDurationProblems(`${path}.target.value`, target.value)
      : findDistanceProblems(`${path}.target.value`, target.value)),
    ...(restBetweenSets ? findRestProblems(`${path}.restBetweenSets`, restBetweenSets) : []),
  ];
}

function findRepsTargetProblems(path: string, { min, max }: RepsTarget): Problem[] {
  return [
    ...findProblem(min < 1, `${path}.min`, `must be at least 1, not ${min}`),
    ...findProblem(max < min, `${path}.max`, `must be at least the minimum of ${min}, not ${max}`),
    ...findRepsLimitProblems(`${path}.max`, max),
  ];
}

function findRestProblems(path: string, { minRest, maxRest, failureRest }: Rest): Problem[] {
  return [
    ...findDurationProblems(`${path}.minRest`, minRest),
    ...findDurationProblems(`${path}.maxRest`, maxRest),
    ...findDurationProblems(`${path}.failureRest`, failureRest),
  ];
}

function findProgressionProblems(path: string, { axis, step, ceiling }: ProgressionRule): Problem[] {
  const isPartialRep = (value: BigNumber | undefined) => axis === 'reps' && value?.isInteger() === false;
  return [
    ...findNumberProblems(`${path}.step`, step),
    ...findProblem(axis === 'reps' && step.isNegative(), `${path}.step`, `must not be negative: ${step.toString()}`),
    ...findNegativeProblems(`${path}.ceiling`, ceiling),
    ...findProblem(isPartialRep(step), `${path}.step`, `must be a whole number of reps, not ${step.toString()}`),
    ...findProblem(
      isPartialRep(ceiling),
      `${path}.ceiling`,
      `must be a whole number of reps, not ${ceiling?.toString()}`,
    ),
  ];
}

/** A weight can be negative, because assisted exercises subtract from the bodyweight. */
function findWeightProblems(path: string, weight: Weight | undefined): Problem[] {
  return weight
    ? [
        ...findNumberProblems(path, weight.value),
        ...findProblem(weight.unit === 'nil', `${path}.unit`, 'must be "kilograms" or "pounds"'),
        ...findProblem(
          weight.convertTo('kilograms').value.abs().isGreaterThan(MaxKilograms),
          path,
          `must not be more than ${MaxKilograms} kg: ${weight.value.toString()} ${weight.unit}`,
        ),
      ]
    : [];
}

function findRepsLimitProblems(path: string, reps: number | undefined): Problem[] {
  return findProblem(reps !== undefined && reps > MaxReps, path, `must not be more than ${MaxReps}: ${reps}`);
}

function findDistanceProblems(path: string, distance: Distance | undefined): Problem[] {
  return findNegativeProblems(`${path}.value`, distance?.value);
}

function findDurationProblems(path: string, duration: Duration | undefined): Problem[] {
  return findProblem(duration?.isNegative() ?? false, path, `must not be negative: ${duration?.toString()}`);
}

function findNegativeProblems(path: string, value: BigNumber | number | undefined): Problem[] {
  return [
    ...findNumberProblems(path, value),
    ...findProblem(
      value !== undefined && BigNumber(value).isLessThan(0),
      path,
      `must not be negative: ${value?.toString()}`,
    ),
  ];
}

function findNumberProblems(path: string, value: BigNumber | number | undefined): Problem[] {
  return findProblem(value !== undefined && !BigNumber(value).isFinite(), path, 'must be a number');
}

function findYearProblems(path: string, date: { year(): number } | undefined): Problem[] {
  return findProblem(
    date !== undefined && (date.year() < MinYear || date.year() > MaxYear),
    path,
    `must be between the years ${MinYear} and ${MaxYear}, not ${date?.year()}`,
  );
}

function findListProblems<T>(path: string, items: readonly T[], find: (path: string, item: T) => Problem[]): Problem[] {
  return items.flatMap((item, index) => find(`${path}[${index}]`, item));
}

function findProblem(isProblem: boolean, path: string, message: string): Problem[] {
  return isProblem ? [{ path, message }] : [];
}
