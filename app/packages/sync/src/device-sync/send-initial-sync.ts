import { enqueueDeviceSyncMessage, writePairingState } from '../db/device-sync';
import { countRecordsToSend, deleteUnsentRecords, queueAllRecords, readNextPatch } from '../db/device-sync-records';
import { DeviceSyncAddDevice, DeviceSyncReceiver } from '@liftlog/models/device-sync-models';
import type { DeviceSyncHost } from './host';
import { sendMessage } from './send-message';

/** Queues every record for the new device, and introduces the new device to the other receivers. */
export function queueInitialSync(host: DeviceSyncHost) {
  const { identity, pairingState, receivers } = host.state.get();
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
  const options = { isLiveSyncOn: host.device.isLiveSyncOn() };
  const queued = host.db.transaction((tx) => {
    queueAllRecords(tx, newReceiver, identity.deviceSyncId);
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
  host.state.update({ pairingState: queued });
}

function toAddDevice({ deviceSyncId, name, aesKey, syncsFeed }: DeviceSyncReceiver) {
  return new DeviceSyncAddDevice(deviceSyncId, name, aesKey, syncsFeed);
}

/** Returns false if there are records to retry. */
export async function sendInitialSync(host: DeviceSyncHost): Promise<boolean> {
  const { db } = host;
  while (true) {
    const { pairingState, receivers } = host.state.get();
    if (pairingState.type !== 'sending-initial-sync' || pairingState.recordCount === undefined || pairingState.isSent) {
      return true;
    }
    const { receiverDeviceSyncId, recordCount } = pairingState;
    const receiver = receivers[receiverDeviceSyncId];
    if (!receiver) {
      return true;
    }

    const options = { isLiveSyncOn: host.device.isLiveSyncOn() };
    const { patch, records } = readNextPatch(db, receiverDeviceSyncId, options, { recordCount });
    const result = await sendMessage(host, receiverDeviceSyncId, patch, receiver.aesKey);
    if (result !== 'sent') {
      return result === 'receiver-gone' || result === 'stopped-syncing';
    }
    const isStillPairing = host.state.get().pairingState === pairingState;
    const sentState = patch.isEndOfInitialSync && isStillPairing ? { ...pairingState, isSent: true } : undefined;
    db.transaction((tx) => {
      deleteUnsentRecords(tx, receiverDeviceSyncId, records);
      if (sentState) {
        writePairingState(tx, sentState);
      }
    });
    host.state.update({ pairingProgress: patch.initialSyncProgress ?? 0 });
    if (sentState) {
      host.state.update({ pairingState: sentState });
    }
  }
}
