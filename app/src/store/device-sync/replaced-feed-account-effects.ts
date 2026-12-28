import { backendHeaderRecord } from '@liftlog/models/backend';
import { DeviceSyncFeedBackend } from '@liftlog/models/device-sync-models';
import { RequestTarget } from '@liftlog/sync/api/api-client';
import { ApiErrorType } from '@liftlog/sync/api/api-error';
import { readFeedAccountToDelete, writeFeedAccountToDelete } from '@liftlog/sync/db/device-sync';
import { builtInBackend } from '@/store/backends';
import { deleteReplacedFeedAccount } from '@/store/device-sync';
import { createRetry, createTaskQueue } from '@liftlog/sync/device-sync/task-queue';
import type { AddEffectFn } from '@/store/store';

export function addReplacedFeedAccountEffects(addEffect: AddEffectFn) {
  const enqueueTask = createTaskQueue();
  const retry = createRetry();

  addEffect(deleteReplacedFeedAccount, (_, { dispatch, extra: { db, feedApiService, logger } }) =>
    enqueueTask(async () => {
      const account = readFeedAccountToDelete(db);
      if (!account) {
        return;
      }
      const result = await feedApiService.deleteUserAsync(
        { id: account.id, password: account.password },
        toRequestTarget(account.backend),
      );
      if (result.isError()) {
        logger.warn('Could not delete the feed account that this device had before pairing', result.error);
        if ([ApiErrorType.Unknown, ApiErrorType.RateLimited].includes(result.error.type)) {
          retry.schedule(() => dispatch(deleteReplacedFeedAccount()));
          return;
        }
      }
      retry.reset();
      writeFeedAccountToDelete(db, undefined);
    }),
  );
}

function toRequestTarget(backend: DeviceSyncFeedBackend): RequestTarget {
  return backend.type === 'built-in'
    ? { url: builtInBackend.url, headers: {} }
    : { url: backend.url, headers: backendHeaderRecord(backend) };
}
