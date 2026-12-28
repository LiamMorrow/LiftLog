import { deviceSyncSchema } from '@liftlog/database/schema';
import { Database } from '@liftlog/database/database';

/** The workout in progress across devices, which this device doesn't show while live sync is off. */
export function readSyncedWorkoutId(db: Database): string | undefined {
  return db.select({ id: deviceSyncSchema.activeSessionId }).from(deviceSyncSchema).get()?.id ?? undefined;
}

export function writeSyncedWorkoutId(tx: Database, sessionId: string | undefined) {
  const device = tx.select({ leftSessionId: deviceSyncSchema.leftSessionId }).from(deviceSyncSchema).get();
  const hasLeftWorkout = sessionId !== undefined && device?.leftSessionId === sessionId;
  tx.update(deviceSyncSchema)
    .set({ activeSessionId: sessionId ?? null, leftSessionId: hasLeftWorkout ? sessionId : null })
    .run();
}

export function writeLeftSessionId(db: Database, sessionId: string | undefined) {
  db.update(deviceSyncSchema)
    .set({ leftSessionId: sessionId ?? null })
    .run();
}
