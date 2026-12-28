import { deleteUnsentRecords, readNextPatch } from '@/db/device-sync-records';
import { readSyncedWorkoutId } from '@/db/synced-workout';
import type { DeviceSyncContext } from '@/store/device-sync/pairing-effects';
import { sendMessage } from '@/store/device-sync/send-message';
import { selectActiveSession } from '@/store/stored-sessions';

/** Returns false if there are changes to retry. */
export async function sendChanges(context: DeviceSyncContext, receiverDeviceSyncId: string): Promise<boolean> {
  const {
    getState,
    extra: { db },
  } = context;
  while (true) {
    const receiver = getState().deviceSync.receivers[receiverDeviceSyncId];
    if (!receiver) {
      return true;
    }
    const options = {
      isLiveSyncOn: getState().settings.liveSyncEnabled,
      openWorkout: selectActiveSession(getState()),
    };
    const { patch, records } = readNextPatch(db, receiverDeviceSyncId, options);
    const [firstRecord, ...otherRecords] = records;
    if (!firstRecord) {
      return true;
    }
    const isOnlyWorkoutInProgress =
      !otherRecords.length && firstRecord.type === 'sessions' && firstRecord.id === readSyncedWorkoutId(db);
    const result = await sendMessage(context, receiverDeviceSyncId, patch, receiver.aesKey, {
      replacesMessagesAbout: isOnlyWorkoutInProgress ? firstRecord.id : undefined,
    });
    if (result !== 'sent') {
      return result === 'receiver-gone' || result === 'stopped-syncing';
    }
    db.transaction((tx) => deleteUnsentRecords(tx, receiverDeviceSyncId, records));
  }
}
