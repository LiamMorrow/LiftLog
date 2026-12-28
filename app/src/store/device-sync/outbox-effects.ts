import { deviceSyncOutboxSchema } from '@liftlog/database/schema';
import { fromDeviceSyncMessageContentsJSON } from '@liftlog/models/device-sync-models';
import { fromAesKeyJSON } from '@liftlog/models/storage/versions/latest';
import { deviceSyncMessageContentsMigrations } from '@liftlog/models/storage/versions/migrations';
import { flushDeviceSyncOutbox, selectSyncsWithOtherDevices, sendDeviceSyncChanges } from '@/store/device-sync';
import { sendChanges } from '@/store/device-sync/send-changes';
import { queueInitialSync, sendInitialSync } from '@/store/device-sync/send-initial-sync';
import { sendMessage } from '@/store/device-sync/send-message';
import { DeviceSyncContext, stopSyncing } from '@/store/device-sync/pairing-effects';
import { leaveWithExpiredRegistration } from '@/store/device-sync/remove-device-effects';
import { createRetry, createTaskQueue } from '@/store/device-sync/task-queue';
import type { AddEffectFn } from '@/store/store';
import { sleep } from '@/utils/sleep';
import { asc, eq } from 'drizzle-orm';

const SendDelayMs = 1_000;
const LiveSyncSendDelayMs = 250;

export function addOutboxEffects(addEffect: AddEffectFn) {
  const enqueueTask = createTaskQueue();
  const retry = createRetry();
  let isLiveSyncSendWaiting = false;

  addEffect(sendDeviceSyncChanges, async (_, { cancelActiveListeners, dispatch, getState, signal }) => {
    const isLiveSyncOn = getState().settings.liveSyncEnabled;
    if (isLiveSyncOn && isLiveSyncSendWaiting) {
      return;
    }
    cancelActiveListeners();
    isLiveSyncSendWaiting = isLiveSyncOn;
    await sleep(isLiveSyncOn ? LiveSyncSendDelayMs : SendDelayMs);
    if (!signal.aborted) {
      isLiveSyncSendWaiting = false;
      dispatch(flushDeviceSyncOutbox());
    }
  });

  addEffect(flushDeviceSyncOutbox, (_, context) =>
    enqueueTask(async () => {
      if (await flushOutbox(context)) {
        retry.reset();
      } else {
        retry.schedule(() => context.dispatch(flushDeviceSyncOutbox()));
      }
    }),
  );
}

/** Returns false if there are messages to retry. */
async function flushOutbox(context: DeviceSyncContext): Promise<boolean> {
  const {
    getState,
    extra: { db },
  } = context;
  const { identity, isRegistrationExpired } = getState().deviceSync;
  if (!identity) {
    return true;
  }
  queueInitialSync(context);
  const rows = db.select().from(deviceSyncOutboxSchema).orderBy(asc(deviceSyncOutboxSchema.seq)).all();
  const blockedReceivers = new Set<string>();
  const goneReceivers = new Set<string>();

  for (const { seq, receiverDeviceSyncId, contents, encryptionKey } of rows) {
    if (blockedReceivers.has(receiverDeviceSyncId)) {
      continue;
    }
    const removeRow = () => db.delete(deviceSyncOutboxSchema).where(eq(deviceSyncOutboxSchema.seq, seq)).run();
    const key = encryptionKey
      ? fromAesKeyJSON(encryptionKey)
      : getState().deviceSync.receivers[receiverDeviceSyncId]?.aesKey;
    if (!key || goneReceivers.has(receiverDeviceSyncId)) {
      removeRow();
      continue;
    }

    const messageContents = fromDeviceSyncMessageContentsJSON(deviceSyncMessageContentsMigrations.migrate(contents));
    const result = await sendMessage(context, receiverDeviceSyncId, messageContents, key, {
      replacesMessagesAbout: messageContents.type === 'driftCheck' ? 'driftCheck' : undefined,
    });
    if (result === 'stopped-syncing') {
      return true;
    }
    if (result === 'try-again' || (result === 'refused' && !isRegistrationExpired)) {
      blockedReceivers.add(receiverDeviceSyncId);
      continue;
    }
    removeRow();
    if (result === 'receiver-gone') {
      goneReceivers.add(receiverDeviceSyncId);
    }
  }

  if (isRegistrationExpired) {
    return blockedReceivers.size === 0 && (await leaveWithExpiredRegistration(context));
  }

  for (const receiverDeviceSyncId of Object.keys(getState().deviceSync.receivers)) {
    if (blockedReceivers.has(receiverDeviceSyncId)) {
      continue;
    }
    const { pairingState } = getState().deviceSync;
    const needsInitialSync =
      pairingState.type === 'sending-initial-sync' &&
      pairingState.receiverDeviceSyncId === receiverDeviceSyncId &&
      !pairingState.isSent;
    const isEverythingSent = needsInitialSync
      ? await sendInitialSync(context)
      : await sendChanges(context, receiverDeviceSyncId);
    if (!isEverythingSent) {
      blockedReceivers.add(receiverDeviceSyncId);
    }
  }

  const { pairingState } = getState().deviceSync;
  const isLastDevice = !selectSyncsWithOtherDevices(getState()) && pairingState.type === 'not-pairing';
  if (isLastDevice && blockedReceivers.size === 0) {
    await stopSyncing(context);
  }
  return blockedReceivers.size === 0;
}
