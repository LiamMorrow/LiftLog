import { saveDeviceSyncMessagePart } from '@/db/device-sync';
import { DeviceSyncMessageResponse } from '@liftlog/models/device-sync-api-models';
import { DeviceSyncMessagePart } from '@liftlog/models/device-sync-models';
import { ApiErrorType } from '@/services/api-error';
import {
  deviceSyncMessageReceived,
  fetchDeviceSyncInbox,
  flushDeviceSyncOutbox,
  patchDeviceSyncState,
  setPairingProgress,
} from '@/store/device-sync';
import { sendDriftChecks } from '@/store/device-sync/drift-check';
import { handleQueuedMessages } from '@/store/device-sync/handle-queued-messages';
import { DeviceSyncContext, receivePairInvite } from '@/store/device-sync/pairing-effects';
import {
  isEndOfInitialSyncQueued,
  readInitialSyncProgress,
  receiveInitialSync,
} from '@/store/device-sync/receive-initial-sync';
import { createRetry, createTaskQueue } from '@/store/device-sync/task-queue';
import type { AddEffectFn, RootState } from '@/store/store';

const enqueueTask = createTaskQueue();

/** Fetches and applies every change that is waiting on the server. */
export function fetchChanges(context: DeviceSyncContext): Promise<FetchInboxResult> {
  return enqueueTask(async () => {
    await handleQueuedMessages(context);
    const result = await fetchInbox(context);
    if (result === 'fetched') {
      receiveInitialSync(context);
      await handleQueuedMessages(context);
    }
    if (result !== 'try-again') {
      context.dispatch(flushDeviceSyncOutbox());
    }
    return result;
  });
}

export function addInboxEffects(addEffect: AddEffectFn) {
  const retry = createRetry();

  addEffect(fetchDeviceSyncInbox, async (_, context) => {
    const result = await fetchChanges(context);
    if (result === 'try-again') {
      retry.schedule(() => context.dispatch(fetchDeviceSyncInbox()));
      return;
    }
    retry.reset();
    if (result === 'fetched') {
      await sendDriftChecks(context);
    }
  });

  addEffect(deviceSyncMessageReceived, ({ payload: message }, context) =>
    enqueueTask(async () => {
      const inboxKey = selectInboxKey(context.getState());
      await receiveMessages(context, [message]);
      if (selectInboxKey(context.getState()) !== inboxKey || isEndOfInitialSyncQueued(context)) {
        context.dispatch(fetchDeviceSyncInbox());
      }
    }),
  );
}

/** Other devices encrypt their messages to this key, and use its inbox token. */
function selectInboxKey({ deviceSync: { identity, pairingState } }: RootState) {
  return pairingState.type === 'listening' ? pairingState.rsaKeyPair.publicKey : identity?.decryptionKey;
}

type FetchInboxResult = 'fetched' | 'not-registered' | 'try-again';

async function fetchInbox(context: DeviceSyncContext): Promise<FetchInboxResult> {
  const {
    dispatch,
    getState,
    extra: { deviceSyncApiService, deviceSyncEncryptionService, logger },
  } = context;
  while (true) {
    const { identity } = getState().deviceSync;
    const inboxKey = selectInboxKey(getState());
    if (!identity || !inboxKey) {
      return 'not-registered';
    }
    const response = await deviceSyncApiService.getMessagesAsync({
      deviceId: identity.deviceSyncId,
      secret: identity.secret,
      inboxToken: await deviceSyncEncryptionService.getInboxTokenAsync(inboxKey),
    });
    if (!response.isSuccess()) {
      logger.warn('Could not fetch the device sync inbox', response.error);
      if (response.error?.type === ApiErrorType.NotFound) {
        const isRegistrationExpired = getState().deviceSync.pairingState.type === 'not-pairing';
        dispatch(patchDeviceSyncState({ isRegistrationExpired }));
        return 'not-registered';
      }
      return response.error?.type === ApiErrorType.Unauthorized ? 'not-registered' : 'try-again';
    }
    if (!(await receiveMessages(context, response.data.messages))) {
      return 'try-again';
    }
    // Fetching gives the server the current inbox token, and other devices need it before they can reply.
    if (response.data.isLastPage && selectInboxKey(getState()) === inboxKey) {
      dispatch(patchDeviceSyncState({ previousDecryptionKeys: [] }));
      return 'fetched';
    }
  }
}

async function decryptPart(
  { getState, extra: { deviceSyncEncryptionService } }: DeviceSyncContext,
  encryptedMessage: Uint8Array,
): Promise<DeviceSyncMessagePart | undefined> {
  const { identity, previousDecryptionKeys } = getState().deviceSync;
  for (const key of identity ? [identity.decryptionKey, ...previousDecryptionKeys] : []) {
    const part = await deviceSyncEncryptionService.decryptMessagePartAsync(encryptedMessage, key);
    if (part) {
      return part;
    }
  }
  return undefined;
}

/** Returns false if the server still has the messages. */
async function receiveMessages(context: DeviceSyncContext, messages: DeviceSyncMessageResponse[]): Promise<boolean> {
  const {
    dispatch,
    getState,
    extra: { db, deviceSyncApiService, logger },
  } = context;
  const { identity } = getState().deviceSync;
  const isCurrentIdentity = () => getState().deviceSync.identity?.deviceSyncId === identity?.deviceSyncId;
  if (!identity || !messages.length) {
    return true;
  }

  for (const { encryptedMessage } of messages) {
    if (getState().deviceSync.pairingState.type === 'listening') {
      await receivePairInvite(context, identity, encryptedMessage);
    } else {
      const part = await decryptPart(context, encryptedMessage);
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
  const { pairingState, pairingProgress } = getState().deviceSync;
  if (pairingState.type === 'receiving-initial-sync') {
    const latestProgress = readInitialSyncProgress(db, pairingState.senderDeviceSyncId);
    dispatch(setPairingProgress(Math.max(pairingProgress, latestProgress)));
  }
  await handleQueuedMessages(context);
  if (!isCurrentIdentity()) {
    return true;
  }

  const result = await deviceSyncApiService.ackMessagesAsync({
    deviceId: identity.deviceSyncId,
    secret: identity.secret,
    ids: messages.map((x) => x.id),
  });
  return result.isSuccess();
}
