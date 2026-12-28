import { createMigrations } from './migrator';
import { ExerciseDescriptorJSON as InitialExerciseDescriptorJSON } from '../initial';
import { ExerciseDescriptorJSON } from '../latest/exercise-descriptor';

export const exerciseDescriptorMigrations =
  createMigrations<InitialExerciseDescriptorJSON>().build<ExerciseDescriptorJSON>();
