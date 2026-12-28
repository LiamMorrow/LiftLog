import { deviceSyncSchema } from '@/db/schema';
import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

/** The workout in progress across devices, which this device doesn't show while live sync is off. */
export function readSyncedWorkoutId(db: ExpoSQLiteDatabase): string | undefined {
  return db.select({ id: deviceSyncSchema.activeSessionId }).from(deviceSyncSchema).get()?.id ?? undefined;
}

export function writeSyncedWorkoutId(tx: ExpoSQLiteDatabase, sessionId: string | undefined) {
  const device = tx.select({ leftSessionId: deviceSyncSchema.leftSessionId }).from(deviceSyncSchema).get();
  const hasLeftWorkout = sessionId !== undefined && device?.leftSessionId === sessionId;
  tx.update(deviceSyncSchema)
    .set({ activeSessionId: sessionId ?? null, leftSessionId: hasLeftWorkout ? sessionId : null })
    .run();
}

export function writeLeftSessionId(db: ExpoSQLiteDatabase, sessionId: string | undefined) {
  db.update(deviceSyncSchema)
    .set({ leftSessionId: sessionId ?? null })
    .run();
}
