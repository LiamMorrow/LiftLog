import { backendAssignmentsSchema, dataMigrationsSchema } from '@liftlog/database/schema';
import { builtInBackendId } from '@liftlog/models/backend';
import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

export const seedDeviceSyncBackendDataMigration = 'SEED_DEVICE_SYNC_BACKEND';

export async function seedDeviceSyncBackend(db: ExpoSQLiteDatabase) {
  db.transaction((tx) => {
    tx.insert(backendAssignmentsSchema)
      .values({ feature: 'deviceSync', backendId: builtInBackendId })
      .onConflictDoNothing()
      .run();
    tx.insert(dataMigrationsSchema).values({ id: seedDeviceSyncBackendDataMigration }).run();
  });
}
