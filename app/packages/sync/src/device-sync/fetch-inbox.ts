import type { DeviceSyncMessageResponse } from '@liftlog/models/device-sync-api-models';
import type { DeviceSyncMessagePart } from '@liftlog/models/device-sync-models';
import { ApiErrorType } from '../api/api-error';
import { saveDeviceSyncMessagePart } from '../db/device-sync';
import { handleQueuedMessages } from './handle-queued-messages';
import type { DeviceSyncHost, DeviceSyncHostState } from './host';
import { receivePairInvite } from './pairing';
import { isEndOfInitialSyncQueued, readInitialSyncProgress, receiveInitialSync } from './receive-initial-sync';

/** Other devices encrypt their messages to this key, and use its inbox token. */
function getInboxKey({ identity, pairingState }: DeviceSyncHostState) {
  return pairingState.type === 'listening' ? pairingState.rsaKeyPair.publicKey : identity?.decryptionKey;
}

export type FetchInboxResult = 'fetched' | 'not-registered' | 'try-again';

/** Fetches and applies every change that is waiting on the server. */
export async function fetchInbox(host: DeviceSyncHost): Promise<FetchInboxResult> {
  await handleQueuedMessages(host);
  const result = await fetchMessages(host);
  if (result === 'fetched') {
    receiveInitialSync(host);
    await handleQueuedMessages(host);
  }
  if (result !== 'try-again') {
    host.tasks.flushOutbox();
  }
  return result;
}

/** Handles a message from the hub. Returns true if this device has to fetch its inbox. */
export async function receiveHubMessage(host: DeviceSyncHost, message: DeviceSyncMessageResponse): Promise<boolean> {
  const inboxKey = getInboxKey(host.state.get());
  await receiveMessages(host, [message]);
  return getInboxKey(host.state.get()) !== inboxKey || isEndOfInitialSyncQueued(host);
}

async function fetchMessages(host: DeviceSyncHost): Promise<FetchInboxResult> {
  const { apiService, encryptionService, logger } = host;
  while (true) {
    const { identity } = host.state.get();
    const inboxKey = getInboxKey(host.state.get());
    if (!identity || !inboxKey) {
      return 'not-registered';
    }
    const response = await apiService.getMessagesAsync({
      deviceId: identity.deviceSyncId,
      secret: identity.secret,
      inboxToken: await encryptionService.getInboxTokenAsync(inboxKey),
    });
    if (!response.isSuccess()) {
      logger.warn('Could not fetch the device sync inbox', response.error);
      if (response.error?.type === ApiErrorType.NotFound) {
        const isRegistrationExpired = host.state.get().pairingState.type === 'not-pairing';
        host.state.update({ isRegistrationExpired });
        return 'not-registered';
      }
      return response.error?.type === ApiErrorType.Unauthorized ? 'not-registered' : 'try-again';
    }
    if (!(await receiveMessages(host, response.data.messages))) {
      return 'try-again';
    }
    // Fetching gives the server the current inbox token, and other devices need it before they can reply.
    if (response.data.isLastPage && getInboxKey(host.state.get()) === inboxKey) {
      host.state.update({ previousDecryptionKeys: [] });
      return 'fetched';
    }
  }
}

async function decryptPart(
  host: DeviceSyncHost,
  encryptedMessage: Uint8Array,
): Promise<DeviceSyncMessagePart | undefined> {
  const { identity, previousDecryptionKeys } = host.state.get();
  for (const key of identity ? [identity.decryptionKey, ...previousDecryptionKeys] : []) {
    const part = await host.encryptionService.decryptMessagePartAsync(encryptedMessage, key);
    if (part) {
      return part;
    }
  }
  return undefined;
}

/** Returns false if the server still has the messages. */
async function receiveMessages(host: DeviceSyncHost, messages: DeviceSyncMessageResponse[]): Promise<boolean> {
  const { apiService, db, logger } = host;
  const { identity } = host.state.get();
  const isCurrentIdentity = () => host.state.get().identity?.deviceSyncId === identity?.deviceSyncId;
  if (!identity || !messages.length) {
    return true;
  }

  for (const { encryptedMessage } of messages) {
    if (host.state.get().pairingState.type === 'listening') {
      await receivePairInvite(host, identity, encryptedMessage);
    } else {
      const part = await decryptPart(host, encryptedMessage);
      if (part && isCurrentIdentity()) {
        try {
          saveDeviceSyncMessagePart(db, part);
        } catch (error) {
          logger.warn('Could not save part of a device sync message', error);
          const isUnreadable = error instanceof SyntaxError;
          if (!isUnreadable) {
            return false;
          }
        }
      }
    }
    if (!isCurrentIdentity()) {
      return true;
    }
  }
  const { pairingState, pairingProgress } = host.state.get();
  if (pairingState.type === 'receiving-initial-sync') {
    const latestProgress = readInitialSyncProgress(db, pairingState.senderDeviceSyncId);
    host.state.update({ pairingProgress: Math.max(pairingProgress, latestProgress) });
  }
  await handleQueuedMessages(host);
  if (!isCurrentIdentity()) {
    return true;
  }

  const result = await apiService.ackMessagesAsync({
    deviceId: identity.deviceSyncId,
    secret: identity.secret,
    ids: messages.map((x) => x.id),
  });
  return result.isSuccess();
}
