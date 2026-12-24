import { rankExercises } from '@/components/exercises/rank-exercises';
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
