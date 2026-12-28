import { flushOutbox } from '@liftlog/sync/device-sync/flush-outbox';
import { flushDeviceSyncOutbox, sendDeviceSyncChanges } from '@/store/device-sync';
import { createDeviceSyncHost } from '@/store/device-sync/device-sync-host';
import { createRetry, createTaskQueue } from '@liftlog/sync/device-sync/task-queue';
import type { AddEffectFn } from '@/store/store';
import { sleep } from '@/utils/sleep';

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
      if (await flushOutbox(createDeviceSyncHost(context))) {
        retry.reset();
      } else {
        retry.schedule(() => context.dispatch(flushDeviceSyncOutbox()));
      }
    }),
  );
}
