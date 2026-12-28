import { createMigrations } from './migrator';
import { addProgressiveOverloadToExercise } from './steps/add-progressive-overload';
import { repsPerSetToRepsConfig } from './steps/reps-per-set-to-reps-config';
import { addUsesBodyweight } from './steps/add-uses-bodyweight';
import { repsConfigToPlannedSets } from './steps/reps-config-to-planned-sets';
import { addSetTargets } from './steps/add-set-targets';
import { progressiveOverloadToRules } from './steps/progressive-overload-to-rules';
import { SessionJSON as InitialSessionJSON } from '../initial';
import { SessionJSON } from '../latest/session';
import { omit } from '../../../utils/omit';

export const sessionMigrations = createMigrations<InitialSessionJSON>()
  .add((session) => ({
    ...session,
    version: 2,
    blueprint: omit('exercises', session.blueprint), // Don't need to store it twice
    recordedExercises: session.recordedExercises.map((ex) =>
      ex.type === 'RecordedCardioExercise'
        ? ex
        : {
            ...ex,
            blueprint: addProgressiveOverloadToExercise(ex.blueprint),
          },
    ),
  }))
  .add((session) => ({
    ...session,
    version: 3,
    recordedExercises: session.recordedExercises.map((ex) =>
      ex.type === 'RecordedCardioExercise'
        ? ex
        : {
            ...ex,
            blueprint: repsPerSetToRepsConfig(ex.blueprint),
          },
    ),
  }))
  .add((session) => ({
    ...session,
    version: 4,
    recordedExercises: session.recordedExercises.map((ex) =>
      ex.type === 'RecordedCardioExercise'
        ? ex
        : {
            ...ex,
            blueprint: addUsesBodyweight(ex.blueprint),
          },
    ),
  }))
  .add((session) => ({
    ...session,
    version: 5,
    recordedExercises: session.recordedExercises.map((ex) =>
      ex.type === 'RecordedCardioExercise'
        ? ex
        : {
            ...ex,
            blueprint: repsConfigToPlannedSets(ex.blueprint),
          },
    ),
  }))
  .add((session) => ({
    ...session,
    version: 6,
    recordedExercises: session.recordedExercises.map((ex) =>
      ex.type === 'RecordedCardioExercise' ? ex : addSetTargets(ex),
    ),
  }))
  .add((session) => ({
    ...session,
    version: 7,
    recordedExercises: session.recordedExercises.map((ex) =>
      ex.type === 'RecordedCardioExercise'
        ? ex
        : {
            ...ex,
            blueprint: progressiveOverloadToRules(ex.blueprint),
          },
    ),
  }))
  .build<SessionJSON>();
