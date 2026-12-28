import { ExerciseDescriptor, fromExerciseDescriptorJSON } from '@liftlog/models/exercise-models';
import { exerciseDescriptorMigrations } from '@liftlog/models/storage/versions/migrations';
import type { Database } from './database';
import { exercisesSchema } from './schema';

export function readExercises(db: Database): Record<string, ExerciseDescriptor> {
  const rows = db.select().from(exercisesSchema).all();
  return Object.fromEntries(
    rows.map((x) => [x.id, fromExerciseDescriptorJSON(exerciseDescriptorMigrations.migrate(x.payload))]),
  );
}
