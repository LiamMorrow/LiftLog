import { Duration, LocalDate, OffsetDateTime } from '@js-joda/core';
import BigNumber from 'bignumber.js';
import { describe, expect, it } from 'vitest';
import {
  CardioExerciseBlueprint,
  CardioExerciseSetBlueprint,
  ProgramBlueprint,
  ProgressionRule,
  Rest,
  SessionBlueprint,
  WeightedExerciseBlueprint,
  type WeightedExerciseBlueprintInit,
} from './blueprint-models';
import { BuiltInPrograms } from './built-in-programs';
import { findProgramProblems, findSessionProblems } from './find-problems';
import {
  EmptySession,
  PotentialSet,
  RecordedCardioExercise,
  RecordedCardioExerciseSet,
  RecordedSet,
  RecordedWeightedExercise,
} from './session-models';
import { Weight } from './weight';

const validSession = EmptySession.with({ date: LocalDate.of(2026, 1, 5) });
const validTime = OffsetDateTime.parse('2026-01-05T10:00:00+10:00');
const getProblemPaths = (session: typeof validSession) => findSessionProblems(session).map((x) => x.path);

const withSet = (set: Partial<Parameters<typeof PotentialSet.of>[0]>) =>
  validSession.with({
    recordedExercises: [
      new RecordedWeightedExercise(
        WeightedExerciseBlueprint.of(),
        [PotentialSet.of({ weight: new Weight(60, 'kilograms'), target: { min: 8, max: 10 }, ...set })],
        undefined,
      ),
    ],
  });
const withReps = (repsCompleted: number, completionDateTime = validTime) =>
  withSet({ set: RecordedSet.of({ repsCompleted, completionDateTime }) });

const withCardioSet = (set: Partial<RecordedCardioExerciseSet>) =>
  validSession.with({
    recordedExercises: [
      new RecordedCardioExercise(
        CardioExerciseBlueprint.empty(),
        [RecordedCardioExerciseSet.empty(CardioExerciseSetBlueprint.empty()).with(set)],
        undefined,
      ),
    ],
  });

const withExercise = (exercise: WeightedExerciseBlueprintInit) =>
  new ProgramBlueprint(
    'Plan',
    [new SessionBlueprint('Day 1', [WeightedExerciseBlueprint.of(exercise)], '')],
    LocalDate.of(2026, 1, 5),
  );

describe('findSessionProblems', () => {
  it.each([
    ['an empty workout', validSession],
    ['a set of 0 reps', withReps(0)],
    ['a set of 1000 reps', withReps(1000)],
    ['an assisted weight', withSet({ weight: new Weight(-20, 'kilograms') })],
    ['the highest weight', withSet({ weight: new Weight(2000, 'kilograms') })],
    ['more than 2000 pounds', withSet({ weight: new Weight(2001, 'pounds') })],
    ['a decline', withCardioSet({ incline: BigNumber(-2) })],
  ])('accepts %s', (_, session) => {
    expect(findSessionProblems(session)).toEqual([]);
  });

  it.each([
    ['date', validSession.with({ date: LocalDate.of(1, 1, 1) })],
    ['date', validSession.with({ date: LocalDate.of(2101, 1, 1) })],
    ['bodyweight', validSession.with({ bodyweight: new Weight(-80, 'kilograms') })],
    ['bodyweight.unit', validSession.with({ bodyweight: Weight.NIL })],
    ['recordedExercises[0].potentialSets[0].weight', withSet({ weight: new Weight(2001, 'kilograms') })],
    ['recordedExercises[0].potentialSets[0].weight', withSet({ weight: new Weight(-5000, 'pounds') })],
    ['recordedExercises[0].potentialSets[0].weight', withSet({ weight: new Weight(NaN, 'kilograms') })],
    ['recordedExercises[0].potentialSets[0].set.repsCompleted', withReps(-1)],
    ['recordedExercises[0].potentialSets[0].set.repsCompleted', withReps(1001)],
    ['recordedExercises[0].potentialSets[0].set.completionDateTime', withReps(8, validTime.withYear(1800))],
    ['recordedExercises[0].potentialSets[0].target.reps.min', withSet({ target: { min: 0, max: 5 } })],
    ['recordedExercises[0].potentialSets[0].target.reps.max', withSet({ target: { min: 8, max: 5 } })],
    ['recordedExercises[0].sets[0].duration', withCardioSet({ duration: Duration.ofMinutes(-1) })],
    [
      'recordedExercises[0].sets[0].distance.value',
      withCardioSet({ distance: { value: BigNumber(-1), unit: 'mile' } }),
    ],
    ['recordedExercises[0].sets[0].resistance', withCardioSet({ resistance: BigNumber(-1) })],
    ['recordedExercises[0].sets[0].steps', withCardioSet({ steps: -1 })],
  ])('finds the problem in %s', (path, session) => {
    expect(getProblemPaths(session)).toEqual([path]);
  });
});

describe('findProgramProblems', () => {
  it.each(Object.entries(BuiltInPrograms))('accepts the built-in plan %s', (_, program) => {
    expect(findProgramProblems(program)).toEqual([]);
  });

  it.each<[string, WeightedExerciseBlueprintInit]>([
    ['a maximum rest of 0', { restBetweenSets: { ...Rest.short, maxRest: Duration.ZERO } }],
    ['a load step that lowers the weight', { progression: [ProgressionRule.load(BigNumber(-2.5))] }],
  ])('accepts %s', (_, exercise) => {
    expect(findProgramProblems(withExercise(exercise))).toEqual([]);
  });

  it.each<[string, WeightedExerciseBlueprintInit]>([
    ['plannedSets[0].reps.min', { plannedSets: [{ reps: { min: 0, max: 5 } }] }],
    ['plannedSets[0].reps.max', { plannedSets: [{ reps: { min: 8, max: 5 } }] }],
    ['plannedSets[0].reps.max', { plannedSets: [{ reps: { min: 8, max: 1001 } }] }],
    ['restBetweenSets.failureRest', { restBetweenSets: { ...Rest.short, failureRest: Duration.ofSeconds(-1) } }],
    ['progression[0].step', { progression: [ProgressionRule.of({ axis: 'reps', step: BigNumber(-1) })] }],
    ['progression[0].step', { progression: [ProgressionRule.of({ axis: 'reps', step: BigNumber(1.5) })] }],
  ])('finds the problem in %s', (path, exercise) => {
    const problems = findProgramProblems(withExercise(exercise));
    expect(problems.map((x) => x.path)).toEqual([`sessions[0].exercises[0].${path}`]);
  });
});
