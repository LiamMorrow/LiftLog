import { enqueueDeviceSyncMessage, writePairingState } from '@/db/device-sync';
import { countRecordsToSend, deleteUnsentRecords, queueAllRecords, readNextPatch } from '@/db/device-sync-records';
import { DeviceSyncAddDevice, DeviceSyncReceiver } from '@liftlog/models/device-sync-models';
import { setPairingProgress, setPairingState } from '@/store/device-sync';
import type { DeviceSyncContext } from '@/store/device-sync/pairing-effects';
import { sendMessage } from '@/store/device-sync/send-message';

/** Queues every record for the new device, and introduces the new device to the other receivers. */
export function queueInitialSync({ dispatch, getState, extra: { db } }: DeviceSyncContext) {
  const { identity, pairingState, receivers } = getState().deviceSync;
  if (
    !identity ||
    pairingState.type !== 'sending-initial-sync' ||
    !pairingState.isConnected ||
    pairingState.recordCount !== undefined
  ) {
    return;
  }
  const { receiverDeviceSyncId } = pairingState;
  const newReceiver = receivers[receiverDeviceSyncId];
  if (!newReceiver) {
    return;
  }
  const options = { isLiveSyncOn: getState().settings.liveSyncEnabled };
  const queued = db.transaction((tx) => {
    queueAllRecords(tx, receiverDeviceSyncId, identity.deviceSyncId);
    for (const receiver of Object.values(receivers)) {
      if (receiver.deviceSyncId !== receiverDeviceSyncId) {
        enqueueDeviceSyncMessage(tx, receiver.deviceSyncId, toAddDevice(newReceiver));
        enqueueDeviceSyncMessage(tx, receiverDeviceSyncId, toAddDevice(receiver));
      }
    }
    const stateWithCount = { ...pairingState, recordCount: countRecordsToSend(tx, receiverDeviceSyncId, options) };
    writePairingState(tx, stateWithCount);
    return stateWithCount;
  });
  dispatch(setPairingState(queued));
}

function toAddDevice({ deviceSyncId, name, aesKey }: DeviceSyncReceiver) {
  return new DeviceSyncAddDevice(deviceSyncId, name, aesKey);
}

/** Returns false if there are records to retry. */
export async function sendInitialSync(context: DeviceSyncContext): Promise<boolean> {
  const {
    dispatch,
    getState,
    extra: { db },
  } = context;
  while (true) {
    const { pairingState, receivers } = getState().deviceSync;
    if (pairingState.type !== 'sending-initial-sync' || pairingState.recordCount === undefined || pairingState.isSent) {
      return true;
    }
    const { receiverDeviceSyncId, recordCount } = pairingState;
    const receiver = receivers[receiverDeviceSyncId];
    if (!receiver) {
      return true;
    }

    const options = { isLiveSyncOn: getState().settings.liveSyncEnabled };
    const { patch, records } = readNextPatch(db, receiverDeviceSyncId, options, { recordCount });
    const result = await sendMessage(context, receiverDeviceSyncId, patch, receiver.aesKey);
    if (result !== 'sent') {
      return result === 'receiver-gone' || result === 'stopped-syncing';
    }
    const isStillPairing = getState().deviceSync.pairingState === pairingState;
    const sentState = patch.isEndOfInitialSync && isStillPairing ? { ...pairingState, isSent: true } : undefined;
    db.transaction((tx) => {
      deleteUnsentRecords(tx, receiverDeviceSyncId, records);
      if (sentState) {
        writePairingState(tx, sentState);
      }
    });
    dispatch(setPairingProgress(patch.initialSyncProgress ?? 0));
    if (sentState) {
      dispatch(setPairingState(sentState));
    }
  }
}
