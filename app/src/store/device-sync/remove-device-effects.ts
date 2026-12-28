import {
  clearDeviceSync,
  enqueueDeviceSyncMessage,
  keepKeyOfQueuedMessages,
  writePairingState,
  writeRemovedDevice,
} from '@/db/device-sync';
import { wipeFeedTables } from '@liftlog/database/wipe-feed-tables';
import {
  DeviceSyncIdentity,
  DeviceSyncPatch,
  DeviceSyncReceiver,
  DeviceSyncRemoveDevice,
} from '@liftlog/models/device-sync-models';
import { AesKey } from '@liftlog/models/encryption-models';
import { showSnackbar } from '@/store/app';
import {
  deviceSyncReceiverGone,
  fetchDeviceSyncInbox,
  flushDeviceSyncOutbox,
  PairingError,
  patchDeviceSyncState,
  removeDevice,
  resetDeviceSync,
  selectCanRemoveDevices,
  selectSyncsWithOtherDevices,
  setPairingError,
  stopSyncingThisDevice,
} from '@/store/device-sync';
import {
  deleteRegistration,
  DeviceSyncContext,
  forgetReceiver,
  sendWithoutRetry,
  stopSyncing,
} from '@/store/device-sync/pairing-effects';
import { sendChanges } from '@/store/device-sync/send-changes';
import { sendMessage } from '@/store/device-sync/send-message';
import { clearFeedState } from '@/store/feed';
import type { AddEffectFn } from '@/store/store';

export function addRemoveDeviceEffects(addEffect: AddEffectFn) {
  addEffect(removeDevice, async ({ payload: { deviceSyncId } }, { dispatch, getState, extra }) => {
    const { identity, receivers } = getState().deviceSync;
    const { [deviceSyncId]: removedReceiver, ...remainingReceivers } = receivers;
    if (!identity || !removedReceiver || !selectCanRemoveDevices(getState())) {
      return;
    }
    const deviceIds = [identity.deviceSyncId, ...Object.keys(remainingReceivers)];
    const newKeys = Object.fromEntries(
      await Promise.all(deviceIds.map(async (id) => [id, await extra.encryptionService.generateAesKey()] as const)),
    );
    const current = getState().deviceSync;
    if (current.identity !== identity || current.receivers !== receivers) {
      dispatch(removeDevice({ deviceSyncId }));
      return;
    }

    const { pairingState } = current;
    const isPairingWithRemovedDevice =
      pairingState.type === 'sending-initial-sync' && pairingState.receiverDeviceSyncId === deviceSyncId;
    const changes = withNewKeys(identity, remainingReceivers, newKeys);
    extra.db.transaction((tx) => {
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
    dispatch(
      patchDeviceSyncState({
        ...changes,
        previousDecryptionKeys: [...current.previousDecryptionKeys, identity.decryptionKey],
        removedDeviceSyncIds: [...current.removedDeviceSyncIds, deviceSyncId],
        pairingState: isPairingWithRemovedDevice ? { type: 'not-pairing' } : pairingState,
      }),
    );
    dispatch(flushDeviceSyncOutbox());
    dispatch(fetchDeviceSyncInbox());
  });

  addEffect(stopSyncingThisDevice, async (_, context) => {
    const { identity, receivers } = context.getState().deviceSync;
    if (!identity || !selectSyncsWithOtherDevices(context.getState())) {
      await stopSyncing(context);
      return;
    }
    await leaveOtherDevices(context);
    const contents = new DeviceSyncRemoveDevice(identity.deviceSyncId, {});
    await Promise.all(Object.values(receivers).map((x) => sendWithoutRetry(context, identity, x, contents)));
  });
}

export async function handleRemoveDevice(
  context: DeviceSyncContext,
  sender: DeviceSyncReceiver,
  { deviceSyncId, newEncryptionKeys }: DeviceSyncRemoveDevice,
) {
  const {
    dispatch,
    getState,
    extra: { db },
  } = context;
  const { identity, pairingState, previousDecryptionKeys, receivers, removedDeviceSyncIds } = getState().deviceSync;
  if (!identity || removedDeviceSyncIds.includes(deviceSyncId)) {
    return;
  }
  if (deviceSyncId === identity.deviceSyncId) {
    if (pairingState.type === 'receiving-initial-sync') {
      dispatch(deviceSyncReceiverGone({ deviceSyncId: sender.deviceSyncId }));
    } else {
      void leaveOtherDevices(context, 'removed-by-other-device');
    }
    return;
  }
  if (deviceSyncId === sender.deviceSyncId) {
    await forgetReceiver(context, deviceSyncId);
    dispatch(flushDeviceSyncOutbox());
    return;
  }
  const { [deviceSyncId]: _, ...remainingReceivers } = receivers;
  const changes = withNewKeys(identity, remainingReceivers, newEncryptionKeys);
  db.transaction((tx) => writeRemovedDevice(tx, deviceSyncId, changes));
  dispatch(
    patchDeviceSyncState({
      ...changes,
      previousDecryptionKeys: [...previousDecryptionKeys, identity.decryptionKey],
      removedDeviceSyncIds: [...removedDeviceSyncIds, deviceSyncId],
    }),
  );
}

/** Sends the last changes and stops syncing. Returns false if there are changes to retry. */
export async function leaveWithExpiredRegistration(context: DeviceSyncContext): Promise<boolean> {
  const {
    dispatch,
    getState,
    extra: { tolgee },
  } = context;
  const { identity, receivers } = getState().deviceSync;
  let isAnotherDeviceSyncing = false;
  for (const { deviceSyncId, aesKey } of Object.values(receivers)) {
    const emptyPatch = new DeviceSyncPatch({});
    const result = await sendMessage(context, deviceSyncId, emptyPatch, aesKey);
    if (result === 'try-again' || (result === 'sent' && !(await sendChanges(context, deviceSyncId)))) {
      return false;
    }
    isAnotherDeviceSyncing ||= result !== 'receiver-gone';
  }
  if (getState().deviceSync.identity?.deviceSyncId !== identity?.deviceSyncId) {
    return true;
  }
  const leave = isAnotherDeviceSyncing ? leaveOtherDevices : stopSyncing;
  await leave(context, 'registration-expired');
  dispatch(showSnackbar({ text: tolgee.t('device_sync.registration_expired.message'), duration: 10_000 }));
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

/** Forgets the feed account without deleting it from the server, because the other devices still use it. */
async function leaveOtherDevices({ dispatch, getState, extra }: DeviceSyncContext, error?: PairingError) {
  const { identity } = getState().deviceSync;
  extra.db.transaction((tx) => {
    clearDeviceSync(tx);
    wipeFeedTables(tx);
  });
  dispatch(resetDeviceSync());
  dispatch(clearFeedState());
  dispatch(setPairingError(error));
  await deleteRegistration(extra, identity);
}
