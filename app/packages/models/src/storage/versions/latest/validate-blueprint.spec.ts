import { describe, it, expect } from 'vitest';
import { validateLatestProgramBlueprint } from './validate-blueprint';
import type { ProgramBlueprintJSON } from './blueprint';
import type { BigNumberJSON, DurationJSON, LocalDateJSON } from '../libs';

const validBlueprint: ProgramBlueprintJSON = {
  version: 3,
  name: 'Test Plan',
  lastEdited: '2024-01-01' as LocalDateJSON,
  sessions: [
    {
      version: 6,
      name: 'Day 1',
      notes: '',
      exercises: [
        {
          type: 'WeightedExerciseBlueprint',
          name: 'Squat',
          plannedSets: [{ reps: { min: 5, max: 5 } }, { reps: { min: 5, max: 5 } }, { reps: { min: 5, max: 5 } }],
          restBetweenSets: {
            minRest: 'PT1M' as DurationJSON,
            maxRest: 'PT3M' as DurationJSON,
            failureRest: 'PT5M' as DurationJSON,
          },
          supersetWithNext: false,
          notes: '',
          link: '',
          progression: [
            { axis: 'load', step: '2.5' as BigNumberJSON, scope: { type: 'allSets' }, trigger: 'allSetsMetTarget' },
          ],
          resistance: 'external',
        },
      ],
    },
  ],
};

describe('validateLatestProgramBlueprint', () => {
  it('accepts a valid latest blueprint', () => {
    expect(validateLatestProgramBlueprint(validBlueprint).ok).toBe(true);
  });

  it('rejects a blueprint missing a required field, with a message', () => {
    const { version: _version, ...withoutVersion } = validBlueprint;
    const result = validateLatestProgramBlueprint(withoutVersion);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.length).toBeGreaterThan(0);
    }
  });

  it('rejects an unknown exercise type', () => {
    const bad = {
      ...validBlueprint,
      sessions: [{ ...validBlueprint.sessions[0]!, exercises: [{ type: 'NotARealExercise' }] }],
    };
    expect(validateLatestProgramBlueprint(bad).ok).toBe(false);
  });
});
