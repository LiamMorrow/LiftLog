import { recordChanges, SyncedRecordId } from '@liftlog/sync/db/device-sync-records';
import { sendDeviceSyncChanges } from '@/store/device-sync';
import type { AppDispatch } from '@/store/store';
import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

/** Runs `write` in a transaction, and sends the records that it returns to this person's other devices. */
export function commitSyncedChange(
  db: ExpoSQLiteDatabase,
  dispatch: AppDispatch,
  write: (tx: ExpoSQLiteDatabase) => SyncedRecordId[],
) {
  const hasReceivers = db.transaction((tx) => recordChanges(tx, write(tx)));
  if (hasReceivers) {
    dispatch(sendDeviceSyncChanges());
  }
}
