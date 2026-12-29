import { commonExerciseIds } from '@/components/exercises/common-exercises';
import { rankExercises } from '@/components/exercises/rank-exercises';
import { loadCanonicalBuiltInExercises } from '@/services/exercise-catalog';
import { newExerciseDescriptor } from '@liftlog/models/exercise-models';
import { ProgressionKey } from '@liftlog/models/blueprint-models';
import { describe, expect, it } from 'vitest';

const exercises = Object.fromEntries(
  ['Bench Press', 'Curl', 'Dumbbell Bench Press', 'Squat'].map((name) => [name, newExerciseDescriptor(name, [name])]),
);
const used = (name: string, count: number, lastCompletedAtMs = 0) => ({
  name,
  count,
  lastCompletedAtMs,
  progressionKey: name as ProgressionKey,
});

describe('rankExercises', () => {
  it('lists the most performed first, and leaves the rest in order', () => {
    const usage = { squat: used('Squat', 3), curl: used('Curl', 8) };

    expect(rankExercises(exercises, { usage })).toEqual(['Curl', 'Squat', 'Bench Press', 'Dumbbell Bench Press']);
  });

  it('breaks a tie on the most recent', () => {
    const usage = { squat: used('Squat', 3, 2), curl: used('Curl', 3, 1) };

    expect(rankExercises(exercises, { usage }).slice(0, 2)).toEqual(['Squat', 'Curl']);
  });

  it('puts what the workout already has last', () => {
    const usage = { squat: used('Squat', 3), curl: used('Curl', 8) };

    expect(rankExercises(exercises, { usage, inSession: new Set(['curl']) }).at(-1)).toBe('Curl');
  });

  it('leads with what usually comes next, until something is searched', () => {
    const usage = { squat: used('Squat', 3), curl: used('Curl', 8) };
    const likelyNext = ['squat'];

    expect(rankExercises(exercises, { usage, likelyNext })[0]).toBe('Squat');
    expect(rankExercises(exercises, { usage, likelyNext, searchText: 'curl' })[0]).toBe('Curl');
    expect(rankExercises(exercises, { usage, likelyNext, inSession: new Set(['squat']) })[0]).toBe('Curl');
  });

  it('lists common exercises after the performed ones, and before the rest', () => {
    const usage = { curl: used('Curl', 1) };

    expect(rankExercises(exercises, { usage, commonIds: ['Squat', 'Curl'] })).toEqual([
      'Curl',
      'Squat',
      'Bench Press',
      'Dumbbell Bench Press',
    ]);
  });

  it('opens the built-in catalog on the common exercises', async () => {
    const catalog = await loadCanonicalBuiltInExercises();

    expect(rankExercises(catalog, { commonIds: commonExerciseIds }).slice(0, commonExerciseIds.length)).toEqual(
      commonExerciseIds,
    );
    expect(rankExercises(catalog, { commonIds: commonExerciseIds, searchText: 'rdl' })[0]).toBe('Romanian Deadlift');
  });

  it('prefers a performed match, but never over the exact name', () => {
    const usage = { 'dumbbell bench pres': used('Dumbbell Bench Press', 50) };

    expect(rankExercises(exercises, { usage, searchText: 'bench' })[0]).toBe('Dumbbell Bench Press');
    expect(rankExercises(exercises, { usage, searchText: 'bench press' })[0]).toBe('Bench Press');
  });

  it('lists an exercise saved twice once, with its muscles', () => {
    const twice = { copy: newExerciseDescriptor('Squats'), ...exercises };

    expect(rankExercises(twice, { searchText: 'squat' })).toEqual(['Squat']);
  });

  it('keeps only the chosen muscles', () => {
    expect(rankExercises(exercises, { muscles: ['Squat'] })).toEqual(['Squat']);
  });
});
