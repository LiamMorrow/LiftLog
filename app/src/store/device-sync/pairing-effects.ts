import {
  clearDeviceSync,
  deleteDeviceSyncReceiver,
  enqueueDeviceSyncMessage,
  writeDeviceSyncIdentity,
  writeDeviceSyncReceiver,
  writePairingState,
} from '@/db/device-sync';
import {
  DeviceSyncIdentity,
  DeviceSyncMessage,
  DeviceSyncMessageContents,
  DeviceSyncPairingResult,
  DeviceSyncReceiver,
  DeviceSyncRotateKey,
  InitialSyncPairingState,
  PairInvite,
} from '@liftlog/models/device-sync-models';
import { RsaPublicKey } from '@liftlog/models/encryption-models';
import { pairInviteMigrations } from '@liftlog/models/storage/versions/migrations';
import { UnsupportedVersionError } from '@liftlog/models/storage/versions/migrations/migrator';
import { Services } from '@/services';
import { ApiErrorType } from '@/services/api-error';
import {
  cancelPairing,
  confirmPairingConnection,
  deviceSyncReceiverGone,
  fetchDeviceSyncInbox,
  flushDeviceSyncOutbox,
  PairingError,
  patchDeviceSyncState,
  putReceiver,
  removeDevice,
  removeReceiver,
  resetDeviceSync,
  selectUsesPairingLinkBackend,
  sendPairInvite,
  setPairingError,
  setPairingProgress,
  setPairingState,
  showPairingCode,
} from '@/store/device-sync';
import type { AddEffectFn, AppDispatch, RootState } from '@/store/store';
import { uuid } from '@liftlog/models/utils/uuid';
import { Instant } from '@js-joda/core';

export interface DeviceSyncContext {
  dispatch: AppDispatch;
  getState: () => RootState;
  extra: Services;
}

export function addPairingEffects(addEffect: AddEffectFn) {
  let latestAttempt = 0;
  const startAttempt = () => {
    const attempt = ++latestAttempt;
    return () => attempt === latestAttempt;
  };

  addEffect(showPairingCode, async ({ payload: { deviceName, keepsWorkouts } }, { dispatch, getState, extra }) => {
    const { isHydrated, identity: existingIdentity } = getState().deviceSync;
    if (!isHydrated || existingIdentity) {
      return;
    }
    const isCurrentAttempt = startAttempt();
    dispatch(setPairingError(undefined));

    const rsaKeyPair = await extra.encryptionService.generateRsaKeys();
    const identity = await registerDevice(extra, deviceName, rsaKeyPair.publicKey);
    if (!isCurrentAttempt()) {
      await deleteRegistration(extra, identity);
      return;
    }
    if (!identity) {
      dispatch(setPairingError('server-unavailable'));
      return;
    }
    dispatch(patchDeviceSyncState({ identity, pairingState: { type: 'listening', rsaKeyPair, keepsWorkouts } }));
  });

  addEffect(sendPairInvite, async ({ payload: { link, deviceName } }, { dispatch, getState, extra }) => {
    const { isHydrated, identity: existingIdentity, pairingState: existingPairingState } = getState().deviceSync;
    const isSending = existingPairingState.type === 'sending-initial-sync' && !existingPairingState.isSent;
    const isNewDevice = ['listening', 'receiving-initial-sync'].includes(existingPairingState.type);
    if (!isHydrated || isSending || isNewDevice) {
      return;
    }
    const isCurrentAttempt = startAttempt();
    dispatch(setPairingError(undefined));
    if (!selectUsesPairingLinkBackend(getState(), link)) {
      dispatch(setPairingError('different-backend'));
      return;
    }

    const identity = existingIdentity ?? (await registerDevice(extra, deviceName));
    if (!isCurrentAttempt()) {
      if (!existingIdentity) {
        await deleteRegistration(extra, identity);
      }
      return;
    }
    if (!identity) {
      dispatch(setPairingError('server-unavailable'));
      return;
    }

    const pairingState: InitialSyncPairingState = {
      type: 'sending-initial-sync',
      receiverDeviceSyncId: link.deviceSyncId,
      isConnected: false,
    };
    writeDeviceSyncIdentity(extra.db, identity, pairingState);
    dispatch(patchDeviceSyncState({ identity, pairingState, pairingProgress: 0 }));

    const invite = new PairInvite(identity.deviceSyncId, identity.name, identity.decryptionKey);
    const result = await extra.deviceSyncApiService.putMessageAsync({
      toDeviceId: link.deviceSyncId,
      inboxToken: await extra.deviceSyncEncryptionService.getInboxTokenAsync(link.publicKey),
      encryptedMessage: await extra.deviceSyncEncryptionService.encryptPairInviteAsync(invite, link.publicKey),
    });
    if (result.isError() && isCurrentAttempt()) {
      extra.logger.warn('Could not send the pair invite', result.error);
      const isLinkExpired = [ApiErrorType.NotFound, ApiErrorType.Unauthorized].includes(result.error.type);
      await stopPairing({ dispatch, getState, extra }, isLinkExpired ? 'link-expired' : 'server-unavailable');
    }
  });

  addEffect(confirmPairingConnection, (_, { dispatch, getState, extra: { db } }) => {
    const { pairingState } = getState().deviceSync;
    if (pairingState.type !== 'receiving-initial-sync') {
      return;
    }
    const confirmed = { ...pairingState, isConnectionConfirmed: true };
    writePairingState(db, confirmed);
    dispatch(setPairingState(confirmed));
    dispatch(fetchDeviceSyncInbox());
  });

  addEffect(cancelPairing, async (_, context) => {
    startAttempt();
    context.dispatch(setPairingError(undefined));
    const { identity, pairingState, receivers } = context.getState().deviceSync;
    if (pairingState.type === 'not-pairing') {
      return;
    }
    if (pairingState.type === 'sending-initial-sync' && pairingState.isConnected) {
      context.dispatch(removeDevice({ deviceSyncId: pairingState.receiverDeviceSyncId }));
      return;
    }
    const sender =
      pairingState.type === 'receiving-initial-sync' ? receivers[pairingState.senderDeviceSyncId] : undefined;
    await stopPairing(context);
    if (identity && sender) {
      await sendWithoutRetry(context, identity, sender, new DeviceSyncPairingResult('cancelled'));
    }
  });

  addEffect(deviceSyncReceiverGone, async ({ payload: { deviceSyncId } }, context) => {
    await forgetReceiver(context, deviceSyncId);
  });
}

export async function forgetReceiver(context: DeviceSyncContext, deviceSyncId: string) {
  const { dispatch, extra, getState } = context;
  const { pairingState } = getState().deviceSync;
  const isPairingWithDevice =
    (pairingState.type === 'receiving-initial-sync' && pairingState.senderDeviceSyncId === deviceSyncId) ||
    (pairingState.type === 'sending-initial-sync' && pairingState.receiverDeviceSyncId === deviceSyncId);
  if (isPairingWithDevice) {
    await stopPairing(context, 'cancelled-by-other-device');
  } else {
    extra.db.transaction((tx) => deleteDeviceSyncReceiver(tx, deviceSyncId));
    dispatch(removeReceiver(deviceSyncId));
  }
}

export async function receivePairInvite(
  { dispatch, getState, extra }: DeviceSyncContext,
  identity: DeviceSyncIdentity,
  encryptedInvite: Uint8Array,
) {
  const { pairingState: listeningState } = getState().deviceSync;
  if (listeningState.type !== 'listening') {
    return;
  }
  const json = await extra.deviceSyncEncryptionService.decryptPairInviteAsync(
    encryptedInvite,
    listeningState.rsaKeyPair.privateKey,
  );
  if (!json || getState().deviceSync.pairingState !== listeningState) {
    return;
  }

  let invite: PairInvite;
  try {
    invite = PairInvite.fromJSON(pairInviteMigrations.migrate(json));
  } catch (error) {
    extra.logger.warn('Could not read a pair invite', error);
    if (error instanceof UnsupportedVersionError) {
      dispatch(setPairingError('update-required'));
    }
    return;
  }

  const sender: DeviceSyncReceiver = {
    deviceSyncId: invite.senderDeviceSyncId,
    name: invite.senderDeviceName,
    aesKey: invite.senderEncryptionKey,
    lastHeardFromAt: Instant.now(),
  };
  const pairingState: InitialSyncPairingState = {
    type: 'receiving-initial-sync',
    senderDeviceSyncId: sender.deviceSyncId,
    isConnectionConfirmed: false,
    keepsWorkouts: listeningState.keepsWorkouts,
  };
  extra.db.transaction((tx) => {
    writeDeviceSyncIdentity(tx, identity, pairingState);
    writeDeviceSyncReceiver(tx, sender);
    enqueueDeviceSyncMessage(tx, sender.deviceSyncId, new DeviceSyncRotateKey(identity.name, identity.decryptionKey));
  });
  dispatch(putReceiver(sender));
  dispatch(setPairingProgress(0));
  dispatch(setPairingState(pairingState));
}

export function handlePairingResult(
  { dispatch, getState, extra: { db } }: DeviceSyncContext,
  senderDeviceSyncId: string,
  { result }: DeviceSyncPairingResult,
) {
  const { pairingState } = getState().deviceSync;
  if (pairingState.type !== 'sending-initial-sync' || pairingState.receiverDeviceSyncId !== senderDeviceSyncId) {
    return;
  }
  if (result === 'cancelled') {
    dispatch(deviceSyncReceiverGone({ deviceSyncId: senderDeviceSyncId }));
    return;
  }
  writePairingState(db, undefined);
  dispatch(setPairingState({ type: 'not-pairing' }));
}

export function handleRotateKey(
  { dispatch, getState, extra: { db, logger } }: DeviceSyncContext,
  message: DeviceSyncMessage,
  { deviceName, newEncryptionKey }: DeviceSyncRotateKey,
) {
  const { pairingState } = getState().deviceSync;
  if (
    pairingState.type !== 'sending-initial-sync' ||
    pairingState.isConnected ||
    pairingState.receiverDeviceSyncId !== message.senderDeviceSyncId
  ) {
    logger.warn('Ignoring a rotateKey from a device that is not pairing with this device', message.senderDeviceSyncId);
    return;
  }
  const receiver: DeviceSyncReceiver = {
    deviceSyncId: message.senderDeviceSyncId,
    name: deviceName,
    aesKey: newEncryptionKey,
    lastHeardFromAt: message.sentAt,
  };
  const connected = { ...pairingState, isConnected: true };
  db.transaction((tx) => {
    writeDeviceSyncReceiver(tx, receiver);
    writePairingState(tx, connected);
  });
  dispatch(putReceiver(receiver));
  dispatch(setPairingState(connected));
  dispatch(flushDeviceSyncOutbox());
}

async function stopPairing(context: DeviceSyncContext, error?: PairingError) {
  const {
    dispatch,
    getState,
    extra: { db },
  } = context;
  const { pairingState, receivers } = getState().deviceSync;
  const newDeviceSyncId = pairingState.type === 'sending-initial-sync' ? pairingState.receiverDeviceSyncId : undefined;
  const syncsWithOtherDevices = !!newDeviceSyncId && Object.keys(receivers).some((id) => id !== newDeviceSyncId);
  if (!syncsWithOtherDevices) {
    await stopSyncing(context, error);
    return;
  }
  db.transaction((tx) => {
    deleteDeviceSyncReceiver(tx, newDeviceSyncId);
    writePairingState(tx, undefined);
  });
  dispatch(removeReceiver(newDeviceSyncId));
  dispatch(setPairingState({ type: 'not-pairing' }));
  dispatch(setPairingError(error));
}

export async function stopSyncing({ dispatch, getState, extra }: DeviceSyncContext, error?: PairingError) {
  const { identity } = getState().deviceSync;
  extra.db.transaction((tx) => clearDeviceSync(tx));
  dispatch(resetDeviceSync());
  dispatch(setPairingError(error));
  await deleteRegistration(extra, identity);
}

/** For a device that has already forgotten its receivers. */
export async function sendWithoutRetry(
  { extra: { deviceSyncApiService, deviceSyncEncryptionService, logger } }: DeviceSyncContext,
  identity: DeviceSyncIdentity,
  { deviceSyncId, aesKey }: DeviceSyncReceiver,
  contents: DeviceSyncMessageContents,
) {
  const message = new DeviceSyncMessage(uuid(), identity.deviceSyncId, Instant.now(), contents);
  const inboxToken = await deviceSyncEncryptionService.getInboxTokenAsync(aesKey);
  for (const encryptedMessage of await deviceSyncEncryptionService.encryptMessageAsync(message, aesKey)) {
    const result = await deviceSyncApiService.putMessageAsync({
      toDeviceId: deviceSyncId,
      inboxToken,
      encryptedMessage,
    });
    if (result.isError()) {
      logger.warn(`Could not send a ${contents.type} message`, result.error);
    }
  }
}

async function registerDevice(
  { deviceSyncApiService, deviceSyncEncryptionService, encryptionService, logger }: Services,
  name: string,
  inviteKey?: RsaPublicKey,
): Promise<DeviceSyncIdentity | undefined> {
  const decryptionKey = await encryptionService.generateAesKey();
  const result = await deviceSyncApiService.createDeviceAsync({
    inboxToken: await deviceSyncEncryptionService.getInboxTokenAsync(inviteKey ?? decryptionKey),
  });
  if (!result.isSuccess()) {
    logger.warn('Could not register this device for device sync', result.error);
    return undefined;
  }
  return { deviceSyncId: result.data.deviceId, name, secret: result.data.secret, decryptionKey };
}

export async function deleteRegistration(
  { deviceSyncApiService, logger }: Services,
  identity: DeviceSyncIdentity | undefined,
) {
  if (!identity) {
    return;
  }
  const result = await deviceSyncApiService.deleteDeviceAsync({
    deviceId: identity.deviceSyncId,
    secret: identity.secret,
  });
  if (result.isError()) {
    logger.warn('Could not delete the device sync registration. The server deletes it after 90 days', result.error);
  }
}
