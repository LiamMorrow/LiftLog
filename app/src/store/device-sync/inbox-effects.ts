import { fetchInbox, FetchInboxResult, receiveHubMessage } from '@liftlog/sync/device-sync/fetch-inbox';
import { sendDriftChecks } from '@liftlog/sync/device-sync/drift-check';
import { deviceSyncMessageReceived, fetchDeviceSyncInbox } from '@/store/device-sync';
import { createDeviceSyncHost } from '@/store/device-sync/device-sync-host';
import type { DeviceSyncContext } from '@/store/device-sync/pairing-effects';
import { createRetry, createTaskQueue } from '@liftlog/sync/device-sync/task-queue';
import type { AddEffectFn } from '@/store/store';

const enqueueTask = createTaskQueue();

/** Fetches and applies every change that is waiting on the server. */
export function fetchChanges(context: DeviceSyncContext): Promise<FetchInboxResult> {
  return enqueueTask(() => fetchInbox(createDeviceSyncHost(context)));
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
      await sendDriftChecks(createDeviceSyncHost(context));
    }
  });

  addEffect(deviceSyncMessageReceived, ({ payload: message }, context) =>
    enqueueTask(async () => {
      if (await receiveHubMessage(createDeviceSyncHost(context), message)) {
        context.dispatch(fetchDeviceSyncInbox());
      }
    }),
  );
}
