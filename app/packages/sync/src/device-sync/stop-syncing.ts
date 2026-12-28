import { clearDeviceSync, deleteDeviceSyncReceiver, writePairingState } from '../db/device-sync';
import { wipeFeedTables } from '@liftlog/database/wipe-feed-tables';
import type { DeviceSyncHost, PairingError } from './host';
import { isFeedOnAnotherDevice, withoutReceiver } from './receivers';
import { deleteRegistration } from './registration';

export async function stopSyncing(host: DeviceSyncHost, error?: PairingError) {
  const { identity } = host.state.get();
  host.db.transaction((tx) => clearDeviceSync(tx));
  host.events.onStopped({ error, hasForgottenFeed: false });
  await deleteRegistration(host, identity);
}

/**
 * Forgets the feed account if another device still uses the account. The account is never deleted from the server.
 */
export async function leaveOtherDevices(host: DeviceSyncHost, error?: PairingError) {
  const { identity, receivers } = host.state.get();
  const hasForgottenFeed = isFeedOnAnotherDevice(receivers);
  host.db.transaction((tx) => {
    clearDeviceSync(tx);
    if (hasForgottenFeed) {
      wipeFeedTables(tx);
    }
  });
  host.events.onStopped({ error, hasForgottenFeed });
  await deleteRegistration(host, identity);
}

export async function stopPairing(host: DeviceSyncHost, error?: PairingError) {
  const { pairingState, receivers } = host.state.get();
  const newDeviceSyncId = pairingState.type === 'sending-initial-sync' ? pairingState.receiverDeviceSyncId : undefined;
  const syncsWithOtherDevices = !!newDeviceSyncId && Object.keys(receivers).some((id) => id !== newDeviceSyncId);
  if (!syncsWithOtherDevices) {
    await stopSyncing(host, error);
    return;
  }
  host.db.transaction((tx) => {
    deleteDeviceSyncReceiver(tx, newDeviceSyncId);
    writePairingState(tx, undefined);
  });
  host.state.update({
    receivers: withoutReceiver(receivers, newDeviceSyncId),
    pairingState: { type: 'not-pairing' },
    pairingError: error,
  });
}

export async function forgetReceiver(host: DeviceSyncHost, deviceSyncId: string) {
  const { pairingState } = host.state.get();
  const isPairingWithDevice =
    (pairingState.type === 'receiving-initial-sync' && pairingState.senderDeviceSyncId === deviceSyncId) ||
    (pairingState.type === 'sending-initial-sync' && pairingState.receiverDeviceSyncId === deviceSyncId);
  if (isPairingWithDevice) {
    await stopPairing(host, 'cancelled-by-other-device');
  } else {
    host.db.transaction((tx) => deleteDeviceSyncReceiver(tx, deviceSyncId));
    host.state.update({ receivers: withoutReceiver(host.state.get().receivers, deviceSyncId) });
  }
}
