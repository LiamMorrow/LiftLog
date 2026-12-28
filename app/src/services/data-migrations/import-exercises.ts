import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { KeyValueStore } from '../key-value-store';
import { dataMigrationsSchema, exercisesSchema } from '@liftlog/database/schema';
import { ExerciseDescriptor } from '@liftlog/models/exercise-models';
import { exerciseDescriptorMigrations } from '@liftlog/models/storage/versions/migrations';

export const importExercisesDataMigration = 'IMPORT_EXERCISES';

const storageKey = 'ExerciseList';
export async function importExercises(db: ExpoSQLiteDatabase, keyValueStore: KeyValueStore) {
  const savedExercises = JSON.parse((await keyValueStore.getItem(storageKey)) ?? '{}') as Record<
    string,
    ExerciseDescriptor
  >;
  const converted: (typeof exercisesSchema.$inferInsert)[] = Object.entries(savedExercises).map(
    ([id, pojo]) =>
      ({
        id,
        payload: exerciseDescriptorMigrations.migrate(pojo),
      }) satisfies typeof exercisesSchema.$inferInsert,
  );

  db.transaction((tx) => {
    if (converted.length) {
      tx.insert(exercisesSchema).values(converted).run();
    }
    tx.insert(dataMigrationsSchema).values({ id: importExercisesDataMigration }).run();
  });
}
