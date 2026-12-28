import {
  DeviceSyncIdentity,
  DeviceSyncMessage,
  DeviceSyncPairingResult,
  DeviceSyncReceiver,
  DeviceSyncRotateKey,
  InitialSyncPairingState,
  PairInvite,
} from '@liftlog/models/device-sync-models';
import { pairInviteMigrations } from '@liftlog/models/storage/versions/migrations';
import { UnsupportedVersionError } from '@liftlog/models/storage/versions/migrations/migrator';
import { Instant } from '@js-joda/core';
import { ApiErrorType } from '../api/api-error';
import {
  enqueueDeviceSyncMessage,
  writeDeviceSyncIdentity,
  writeDeviceSyncReceiver,
  writePairingState,
} from '../db/device-sync';
import type { PairingLink } from '../pairing-link';
import type { DeviceSyncHost } from './host';
import { withReceiver } from './receivers';
import { deleteRegistration, registerDevice } from './registration';
import { removeDevice } from './remove-device';
import { sendWithoutRetry } from './send-message';
import { stopPairing } from './stop-syncing';

/** A later attempt to pair replaces an attempt that is still waiting for the server. */
export function createPairing() {
  let latestAttempt = 0;
  const startAttempt = () => {
    const attempt = ++latestAttempt;
    return () => attempt === latestAttempt;
  };

  return {
    /** Registers this device and starts listening for a pair invite. Pairing replaces the data on this device. */
    async startListening(
      host: DeviceSyncHost,
      { deviceName, keepsWorkouts }: { deviceName: string; keepsWorkouts: boolean },
    ) {
      if (host.state.get().identity) {
        return;
      }
      const isCurrentAttempt = startAttempt();
      host.state.update({ pairingError: undefined });

      const rsaKeyPair = await host.encryptionService.generatePairingKeysAsync();
      const identity = await registerDevice(host, deviceName, rsaKeyPair.publicKey);
      if (!isCurrentAttempt()) {
        await deleteRegistration(host, identity);
        return;
      }
      if (!identity) {
        host.state.update({ pairingError: 'server-unavailable' });
        return;
      }
      host.state.update({ identity, pairingState: { type: 'listening', rsaKeyPair, keepsWorkouts } });
    },

    /** Only call this once the user has confirmed sending their data to the other device. */
    async sendPairInvite(
      host: DeviceSyncHost,
      { link, deviceName, usesSameBackend }: { link: PairingLink; deviceName: string; usesSameBackend: boolean },
    ) {
      const { identity: existingIdentity, pairingState: existingPairingState } = host.state.get();
      const isSending = existingPairingState.type === 'sending-initial-sync' && !existingPairingState.isSent;
      const isNewDevice = ['listening', 'receiving-initial-sync'].includes(existingPairingState.type);
      if (isSending || isNewDevice) {
        return;
      }
      const isCurrentAttempt = startAttempt();
      host.state.update({ pairingError: undefined });
      if (!usesSameBackend) {
        host.state.update({ pairingError: 'different-backend' });
        return;
      }

      const identity = existingIdentity ?? (await registerDevice(host, deviceName));
      if (!isCurrentAttempt()) {
        if (!existingIdentity) {
          await deleteRegistration(host, identity);
        }
        return;
      }
      if (!identity) {
        host.state.update({ pairingError: 'server-unavailable' });
        return;
      }

      const pairingState: InitialSyncPairingState = {
        type: 'sending-initial-sync',
        receiverDeviceSyncId: link.deviceSyncId,
        syncsFeed: link.syncsFeed,
        isConnected: false,
      };
      writeDeviceSyncIdentity(host.db, identity, pairingState);
      host.state.update({ identity, pairingState, pairingProgress: 0 });

      const invite = new PairInvite(identity.deviceSyncId, identity.name, identity.decryptionKey);
      const result = await host.apiService.putMessageAsync({
        toDeviceId: link.deviceSyncId,
        inboxToken: await host.encryptionService.getInboxTokenAsync(link.publicKey),
        encryptedMessage: await host.encryptionService.encryptPairInviteAsync(invite, link.publicKey),
      });
      if (result.isError() && isCurrentAttempt()) {
        host.logger.warn('Could not send the pair invite', result.error);
        const isLinkExpired = [ApiErrorType.NotFound, ApiErrorType.Unauthorized].includes(result.error.type);
        await stopPairing(host, isLinkExpired ? 'link-expired' : 'server-unavailable');
      }
    },

    async cancelPairing(host: DeviceSyncHost) {
      startAttempt();
      host.state.update({ pairingError: undefined });
      const { identity, pairingState, receivers } = host.state.get();
      if (pairingState.type === 'not-pairing') {
        return;
      }
      if (pairingState.type === 'sending-initial-sync' && pairingState.isConnected) {
        await removeDevice(host, pairingState.receiverDeviceSyncId);
        return;
      }
      const sender =
        pairingState.type === 'receiving-initial-sync' ? receivers[pairingState.senderDeviceSyncId] : undefined;
      await stopPairing(host);
      if (identity && sender) {
        await sendWithoutRetry(host, identity, sender, new DeviceSyncPairingResult('cancelled'));
      }
    },
  };
}

/** The user has said that the other device shows this device as connected. */
export function confirmPairingConnection(host: DeviceSyncHost) {
  const { pairingState } = host.state.get();
  if (pairingState.type !== 'receiving-initial-sync') {
    return;
  }
  const confirmed = { ...pairingState, isConnectionConfirmed: true };
  writePairingState(host.db, confirmed);
  host.state.update({ pairingState: confirmed });
  host.tasks.fetchInbox();
}

export async function receivePairInvite(
  host: DeviceSyncHost,
  identity: DeviceSyncIdentity,
  encryptedInvite: Uint8Array,
) {
  const { pairingState: listeningState } = host.state.get();
  if (listeningState.type !== 'listening') {
    return;
  }
  const json = await host.encryptionService.decryptPairInviteAsync(
    encryptedInvite,
    listeningState.rsaKeyPair.privateKey,
  );
  if (!json || host.state.get().pairingState !== listeningState) {
    return;
  }

  let invite: PairInvite;
  try {
    invite = PairInvite.fromJSON(pairInviteMigrations.migrate(json));
  } catch (error) {
    host.logger.warn('Could not read a pair invite', error);
    if (error instanceof UnsupportedVersionError) {
      host.state.update({ pairingError: 'update-required' });
    }
    return;
  }

  const sender: DeviceSyncReceiver = {
    deviceSyncId: invite.senderDeviceSyncId,
    name: invite.senderDeviceName,
    aesKey: invite.senderEncryptionKey,
    lastHeardFromAt: Instant.now(),
    syncsFeed: true,
  };
  const pairingState: InitialSyncPairingState = {
    type: 'receiving-initial-sync',
    senderDeviceSyncId: sender.deviceSyncId,
    isConnectionConfirmed: false,
    keepsWorkouts: listeningState.keepsWorkouts,
  };
  host.db.transaction((tx) => {
    writeDeviceSyncIdentity(tx, identity, pairingState);
    writeDeviceSyncReceiver(tx, sender);
    enqueueDeviceSyncMessage(tx, sender.deviceSyncId, new DeviceSyncRotateKey(identity.name, identity.decryptionKey));
  });
  host.state.update({
    receivers: withReceiver(host.state.get().receivers, sender),
    pairingProgress: 0,
    pairingState,
  });
}

export function handlePairingResult(
  host: DeviceSyncHost,
  senderDeviceSyncId: string,
  { result }: DeviceSyncPairingResult,
) {
  const { pairingState } = host.state.get();
  if (pairingState.type !== 'sending-initial-sync' || pairingState.receiverDeviceSyncId !== senderDeviceSyncId) {
    return;
  }
  if (result === 'cancelled') {
    host.tasks.forgetReceiver(senderDeviceSyncId);
    return;
  }
  writePairingState(host.db, undefined);
  host.state.update({ pairingState: { type: 'not-pairing' } });
}

export function handleRotateKey(
  host: DeviceSyncHost,
  message: DeviceSyncMessage,
  { deviceName, newEncryptionKey }: DeviceSyncRotateKey,
) {
  const { pairingState } = host.state.get();
  if (
    pairingState.type !== 'sending-initial-sync' ||
    pairingState.isConnected ||
    pairingState.receiverDeviceSyncId !== message.senderDeviceSyncId
  ) {
    host.logger.warn(
      'Ignoring a rotateKey from a device that is not pairing with this device',
      message.senderDeviceSyncId,
    );
    return;
  }
  const receiver: DeviceSyncReceiver = {
    deviceSyncId: message.senderDeviceSyncId,
    name: deviceName,
    aesKey: newEncryptionKey,
    lastHeardFromAt: message.sentAt,
    syncsFeed: pairingState.syncsFeed,
  };
  const connected = { ...pairingState, isConnected: true };
  host.db.transaction((tx) => {
    writeDeviceSyncReceiver(tx, receiver);
    writePairingState(tx, connected);
  });
  host.state.update({ receivers: withReceiver(host.state.get().receivers, receiver), pairingState: connected });
  host.tasks.flushOutbox();
}
