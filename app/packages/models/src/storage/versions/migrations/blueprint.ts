import {
  ProgramBlueprintJSON as InitialProgramBlueprintJSON,
  SessionBlueprintJSON as InitialSessionBlueprintJSON,
} from '../initial';
import { ProgramBlueprintJSON, SessionBlueprintJSON } from '../latest/blueprint';
import { createMigrations } from './migrator';
import { addProgressiveOverloadToExercise } from './steps/add-progressive-overload';
import { repsPerSetToRepsConfig } from './steps/reps-per-set-to-reps-config';
import { addUsesBodyweight } from './steps/add-uses-bodyweight';
import { repsConfigToPlannedSets } from './steps/reps-config-to-planned-sets';
import { progressiveOverloadToRules } from './steps/progressive-overload-to-rules';

export const sessionBlueprintMigrations = createMigrations<InitialSessionBlueprintJSON>()
  .add((value) => ({
    version: 2 as const,
    exercises: value.exercises.map((x) =>
      x.type === 'WeightedExerciseBlueprint' ? addProgressiveOverloadToExercise(x) : x,
    ),
    name: value.name,
    notes: value.notes,
  }))
  .add((value) => ({
    version: 3 as const,
    exercises: value.exercises.map((x) => (x.type === 'WeightedExerciseBlueprint' ? repsPerSetToRepsConfig(x) : x)),
    name: value.name,
    notes: value.notes,
  }))
  .add((value) => ({
    version: 4 as const,
    exercises: value.exercises.map((x) => (x.type === 'WeightedExerciseBlueprint' ? addUsesBodyweight(x) : x)),
    name: value.name,
    notes: value.notes,
  }))
  .add((value) => ({
    version: 5 as const,
    exercises: value.exercises.map((x) => (x.type === 'WeightedExerciseBlueprint' ? repsConfigToPlannedSets(x) : x)),
    name: value.name,
    notes: value.notes,
  }))
  .add((value) => ({
    version: 6 as const,
    exercises: value.exercises.map((x) => (x.type === 'WeightedExerciseBlueprint' ? progressiveOverloadToRules(x) : x)),
    name: value.name,
    notes: value.notes,
  }))
  .build<SessionBlueprintJSON>();

export const programBlueprintMigrations = createMigrations<InitialProgramBlueprintJSON>({ pseudoMigrateUntil: 3 })
  .dependsOn({
    sessions: sessionBlueprintMigrations,
  })
  .build<ProgramBlueprintJSON>();
