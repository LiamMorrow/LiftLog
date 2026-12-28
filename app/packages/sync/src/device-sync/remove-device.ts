import {
  DeviceSyncIdentity,
  DeviceSyncPatch,
  DeviceSyncReceiver,
  DeviceSyncRemoveDevice,
} from '@liftlog/models/device-sync-models';
import type { AesKey } from '@liftlog/models/encryption-models';
import {
  enqueueDeviceSyncMessage,
  keepKeyOfQueuedMessages,
  writePairingState,
  writeRemovedDevice,
} from '../db/device-sync';
import type { DeviceSyncHost, PairingState } from './host';
import { withoutReceiver } from './receivers';
import { sendChanges } from './send-changes';
import { sendMessage, sendWithoutRetry } from './send-message';
import { forgetReceiver, leaveOtherDevices, stopSyncing } from './stop-syncing';

/** While a new device is connecting, it needs the keys that removing a device would replace. */
export function canRemoveDevices(pairingState: PairingState): boolean {
  return (
    pairingState.type === 'not-pairing' || (pairingState.type === 'sending-initial-sync' && pairingState.isConnected)
  );
}

/** Removes another device from every device, and replaces the keys that it knows. */
export async function removeDevice(host: DeviceSyncHost, deviceSyncId: string): Promise<void> {
  const { identity, pairingState: initialPairingState, receivers } = host.state.get();
  const removedReceiver = receivers[deviceSyncId];
  const remainingReceivers = withoutReceiver(receivers, deviceSyncId);
  if (!identity || !removedReceiver || !canRemoveDevices(initialPairingState)) {
    return;
  }
  const deviceIds = [identity.deviceSyncId, ...Object.keys(remainingReceivers)];
  const newKeys = Object.fromEntries(
    await Promise.all(
      deviceIds.map(async (id) => [id, await host.encryptionService.generateDecryptionKeyAsync()] as const),
    ),
  );
  const current = host.state.get();
  if (current.identity !== identity || current.receivers !== receivers) {
    await removeDevice(host, deviceSyncId);
    return;
  }

  const { pairingState } = current;
  const isPairingWithRemovedDevice =
    pairingState.type === 'sending-initial-sync' && pairingState.receiverDeviceSyncId === deviceSyncId;
  const changes = withNewKeys(identity, remainingReceivers, newKeys);
  host.db.transaction((tx) => {
    for (const receiver of Object.values(remainingReceivers)) {
      const contents = new DeviceSyncRemoveDevice(deviceSyncId, newKeys);
      keepKeyOfQueuedMessages(tx, receiver);
      enqueueDeviceSyncMessage(tx, receiver.deviceSyncId, contents, receiver.aesKey);
    }
    writeRemovedDevice(tx, deviceSyncId, changes);
    enqueueDeviceSyncMessage(tx, deviceSyncId, new DeviceSyncRemoveDevice(deviceSyncId, {}), removedReceiver.aesKey);
    if (isPairingWithRemovedDevice) {
      writePairingState(tx, undefined);
    }
  });
  host.state.update({
    ...changes,
    previousDecryptionKeys: [...current.previousDecryptionKeys, identity.decryptionKey],
    removedDeviceSyncIds: [...current.removedDeviceSyncIds, deviceSyncId],
    pairingState: isPairingWithRemovedDevice ? { type: 'not-pairing' } : pairingState,
  });
  host.tasks.flushOutbox();
  host.tasks.fetchInbox();
}

export async function stopSyncingThisDevice(host: DeviceSyncHost) {
  const { identity, receivers } = host.state.get();
  if (!identity || !Object.keys(receivers).length) {
    await stopSyncing(host);
    return;
  }
  await leaveOtherDevices(host);
  const contents = new DeviceSyncRemoveDevice(identity.deviceSyncId, {});
  await Promise.all(Object.values(receivers).map((x) => sendWithoutRetry(host, identity, x, contents)));
}

export async function handleRemoveDevice(
  host: DeviceSyncHost,
  sender: DeviceSyncReceiver,
  { deviceSyncId, newEncryptionKeys }: DeviceSyncRemoveDevice,
) {
  const { identity, pairingState, previousDecryptionKeys, receivers, removedDeviceSyncIds } = host.state.get();
  if (!identity || removedDeviceSyncIds.includes(deviceSyncId)) {
    return;
  }
  if (deviceSyncId === identity.deviceSyncId) {
    if (pairingState.type === 'receiving-initial-sync') {
      host.tasks.forgetReceiver(sender.deviceSyncId);
    } else {
      void leaveOtherDevices(host, 'removed-by-other-device');
    }
    return;
  }
  if (deviceSyncId === sender.deviceSyncId) {
    await forgetReceiver(host, deviceSyncId);
    host.tasks.flushOutbox();
    return;
  }
  const changes = withNewKeys(identity, withoutReceiver(receivers, deviceSyncId), newEncryptionKeys);
  host.db.transaction((tx) => writeRemovedDevice(tx, deviceSyncId, changes));
  host.state.update({
    ...changes,
    previousDecryptionKeys: [...previousDecryptionKeys, identity.decryptionKey],
    removedDeviceSyncIds: [...removedDeviceSyncIds, deviceSyncId],
  });
}

/** Sends the last changes and stops syncing. Returns false if there are changes to retry. */
export async function leaveWithExpiredRegistration(host: DeviceSyncHost): Promise<boolean> {
  const { identity, receivers } = host.state.get();
  let isAnotherDeviceSyncing = false;
  for (const { deviceSyncId, aesKey } of Object.values(receivers)) {
    const emptyPatch = new DeviceSyncPatch({});
    const result = await sendMessage(host, deviceSyncId, emptyPatch, aesKey);
    if (result === 'try-again' || (result === 'sent' && !(await sendChanges(host, deviceSyncId)))) {
      return false;
    }
    isAnotherDeviceSyncing ||= result !== 'receiver-gone';
  }
  if (host.state.get().identity?.deviceSyncId !== identity?.deviceSyncId) {
    return true;
  }
  const leave = isAnotherDeviceSyncing ? leaveOtherDevices : stopSyncing;
  await leave(host, 'registration-expired');
  return true;
}

function withNewKeys(
  identity: DeviceSyncIdentity,
  receivers: Record<string, DeviceSyncReceiver>,
  newKeys: Record<string, AesKey>,
) {
  return {
    identity: { ...identity, decryptionKey: newKeys[identity.deviceSyncId] ?? identity.decryptionKey },
    receivers: Object.fromEntries(
      Object.values(receivers).map((x) => [x.deviceSyncId, { ...x, aesKey: newKeys[x.deviceSyncId] ?? x.aesKey }]),
    ),
  };
}
