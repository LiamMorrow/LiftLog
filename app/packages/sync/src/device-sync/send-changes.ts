import { deleteUnsentRecords, readNextPatch } from '../db/device-sync-records';
import { readSyncedWorkoutId } from '../db/synced-workout';
import type { DeviceSyncHost } from './host';
import { sendMessage } from './send-message';

/** Returns false if there are changes to retry. */
export async function sendChanges(host: DeviceSyncHost, receiverDeviceSyncId: string): Promise<boolean> {
  const { db } = host;
  while (true) {
    const receiver = host.state.get().receivers[receiverDeviceSyncId];
    if (!receiver) {
      return true;
    }
    const options = { isLiveSyncOn: host.device.isLiveSyncOn(), openWorkout: host.device.getOpenWorkout() };
    const { patch, records } = readNextPatch(db, receiverDeviceSyncId, options);
    const [firstRecord, ...otherRecords] = records;
    if (!firstRecord) {
      return true;
    }
    const isOnlyWorkoutInProgress =
      !otherRecords.length && firstRecord.type === 'sessions' && firstRecord.id === readSyncedWorkoutId(db);
    const result = await sendMessage(host, receiverDeviceSyncId, patch, receiver.aesKey, {
      replacesMessagesAbout: isOnlyWorkoutInProgress ? firstRecord.id : undefined,
    });
    if (result !== 'sent') {
      return result === 'receiver-gone' || result === 'stopped-syncing';
    }
    db.transaction((tx) => deleteUnsentRecords(tx, receiverDeviceSyncId, records));
  }
}
