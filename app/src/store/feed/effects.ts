import { Instant } from '@js-joda/core';
import { AddEffectFn, RootState } from '@/store/store';
import {
  addUnpublishedSessionId,
  clearFeedState,
  createFeedIdentity,
  feedApiError,
  fetchInboxItems,
  initializeFeedStateSlice,
  patchFeedState,
  publishUnpublishedSessions,
  removeFeedItems,
  removeReactionsForEvents,
  removeRevokableFollowSecret,
  removeSentReaction,
  removeUnpublishedSessionId,
  rejectLegacyFollowRequests,
  resetFeedAccount,
  restoreFeedBackup,
  revokeFollowSecrets,
  rotateFeedKey,
  selectFeedIdentityRemote,
  selectOwnFeedUserId,
  setIdentity,
  setIsHydrated,
  setSentReaction,
  updateFeedIdentity,
  upsertFeedItems,
  upsertReceivedReactions,
} from '@/store/feed';
import { RemoteData } from '@liftlog/models/remote';
import { addSharedItemEffects } from '@/store/feed/shared-item-effects';
import { showSnackbar } from '@/store/app';
import { addFeedItemEffects } from '@/store/feed/feed-items-effects';
import { addInboxEffects } from '@/store/feed/inbox-effects';
import { addFriendEffects } from '@/store/feed/friend-effects';
import { addReactionEffects } from '@/store/feed/reaction-effects';
import { addOutboxEffects } from '@/store/feed/outbox-effects';
import { addRotationEffects, keyHolders } from '@/store/feed/rotation-effects';
import { addRepairEffects } from '@/store/feed/repair-effects';
import { addLiveSessionEffects } from '@/store/feed/live-session-effects';
import { addFeedHubEffects } from '@/store/feed/feed-hub-effects';
import { ApiErrorType, ApiResult } from '@liftlog/sync/api/api-error';
import { Platform } from 'react-native';
import {
  feedIdentitySchema,
  feedItemsSchema,
  feedReactionsSchema,
  feedRevokedFollowSecretsSchema,
  feedSentReactionsSchema,
  feedUnpublishedSessionsSchema,
} from '@liftlog/database/schema';
import { eq, inArray, sql } from 'drizzle-orm';
import { upsert } from '@liftlog/database/helpers';
import { FeedIdentity, ReceivedReaction, SentReaction, SessionUserEvent } from '@liftlog/models/feed-models';
import { Dispatch } from '@reduxjs/toolkit';
import { EncryptionService } from '@liftlog/sync/encryption-service';
import { Logger } from '@/services/logger';
import { toRecord } from '@/utils/reduce';
import { feedIdentityMigrations, sessionUserEventMigrations } from '@liftlog/models/storage/versions/migrations';
import { setBackendAssignment, switchFeedBackend } from '@/store/backends';
import { readFriends, writeFriends } from '@liftlog/database/feed-friends';
import { enqueueOutboxMessages } from '@liftlog/database/feed-outbox';
import {
  feedAccountRecord,
  readFeedRecordIds,
  toRecordIds,
  uniqueRecordIds,
} from '@liftlog/sync/db/device-sync-records';
import { wipeFeedTables } from '@liftlog/database/wipe-feed-tables';
import { selectSyncsWithOtherDevices } from '@/store/device-sync';
import { commitSyncedChange } from '@/store/device-sync/commit-synced-change';
import { createAndStoreFeedIdentity } from '@/store/feed/create-feed-identity';

export function applyFeedEffects(addEffect: AddEffectFn) {
  addEffect(
    initializeFeedStateSlice,
    async (_, { cancelActiveListeners, getState, dispatch, extra: { db, logger, encryptionService } }) => {
      cancelActiveListeners();
      const sw = performance.now();
      try {
        const identity = (await db.select().from(feedIdentitySchema)).at(0);
        dispatch(
          patchFeedState({
            identity: identity
              ? RemoteData.success(FeedIdentity.fromJSON(feedIdentityMigrations.migrate(identity.payload)))
              : RemoteData.notAsked(),
            feed: (await db.select().from(feedItemsSchema)).map((x) =>
              SessionUserEvent.fromJSON(sessionUserEventMigrations.migrate(x.payload)),
            ),
            friends: readFriends(db).reduce(
              toRecord(
                (x) => x.id,
                (x) => x,
              ),
              {},
            ),
            revokedFollowSecrets: (await db.select().from(feedRevokedFollowSecretsSchema)).map((x) => x.secret),
            receivedReactions: (await db.select().from(feedReactionsSchema))
              .map((x) => ReceivedReaction.fromJSON(x.payload))
              .reduce(
                toRecord(
                  (x) => x.id,
                  (x) => x,
                ),
                {},
              ),
            sentReactions: (await db.select().from(feedSentReactionsSchema))
              .map((x) => SentReaction.fromJSON(x.payload))
              .reduce(
                toRecord(
                  (x) => x.id,
                  (x) => x,
                ),
                {},
              ),
          }),
        );
        if (identity) {
          await fixIosBadRSAKey(getState, dispatch, encryptionService, logger);
          const loaded = selectFeedIdentityRemote(getState()).unwrapOr(undefined);
          if (loaded && loaded.aesKey.algorithm !== 'AES-GCM') {
            dispatch(rotateFeedKey());
          }
        }

        dispatch(setIsHydrated(true));
        dispatch(revokeFollowSecrets({ fromUserAction: false }));
        // Refreshes the identity if it no longer exists on the server
        const hydrated = selectFeedIdentityRemote(getState()).unwrapOr(undefined);
        dispatch(
          updateFeedIdentity({
            fromUserAction: false,
            updates: hydrated && !hydrated.shareSecret ? { shareSecret: encryptionService.generateShareSecret() } : {},
          }),
        );
        dispatch(rejectLegacyFollowRequests());
        dispatch(fetchInboxItems({ fromUserAction: false }));
        const elapsedMilliseconds = performance.now() - sw;
        logger.info(`Feed state initialized in ${elapsedMilliseconds}ms`);
      } catch (e) {
        logger.error('Failed to initialize feed state', e);
        throw e;
      }
    },
  );
  addEffect(clearFeedState, (_, { dispatch, extra: { db } }) => {
    commitSyncedChange(db, dispatch, (tx) => {
      const deletedRecords = readFeedRecordIds(tx);
      wipeFeedTables(tx);
      return deletedRecords;
    });
  });

  addEffect(
    restoreFeedBackup,
    async (
      action,
      { dispatch, getState, extra: { db, feedIdentityService, feedFollowService, encryptionService } },
    ) => {
      const { feedItems, friends } = action.payload;
      const current = selectFeedIdentityRemote(getState()).unwrapOr(undefined);
      if (current && current.id !== action.payload.identity.id) {
        const result = await feedIdentityService.deleteFeedIdentityAsync(current);
        if (result.isError() && result.error.type !== ApiErrorType.NotFound) {
          dispatch(feedApiError({ messageKey: 'feed.error.replace_account.message', error: result.error, action }));
          return;
        }
      }

      const identity = action.payload.identity.withRotatedAesKey(
        await encryptionService.generateAesKey(),
        Instant.now(),
      );
      const outbox = await Promise.all([
        ...friends
          .filter((friend) => friend.status === 'friend' || friend.status === 'pending')
          .map((friend) => feedFollowService.friendRequestMessage(identity, friend)),
        ...keyHolders(friends).map((friend) => feedFollowService.friendKeysMessage(identity, friend, friend.mySecret)),
      ]);

      commitSyncedChange(db, dispatch, (tx) => {
        const replacedRecords = readFeedRecordIds(tx);
        wipeFeedTables(tx);
        upsert(tx, feedIdentitySchema, [{ id: 0, payload: identity.toJSON() }]);
        upsert(
          tx,
          feedItemsSchema,
          feedItems.map((x) => ({ id: x.id, payload: x.toJSON() })),
        );
        writeFriends(tx, friends);
        enqueueOutboxMessages(tx, outbox);
        return uniqueRecordIds([...replacedRecords, ...readFeedRecordIds(tx)]);
      });
      dispatch(initializeFeedStateSlice());
    },
  );

  addEffect(setIdentity, (action, { dispatch, extra: { db } }) => {
    if (!action.payload.isSuccess()) {
      return;
    }
    const payload = action.payload.data.toJSON();
    commitSyncedChange(db, dispatch, (tx) => {
      const before = tx.select().from(feedIdentitySchema).get()?.payload;
      upsert(tx, feedIdentitySchema, [{ id: 0, payload }]);
      return JSON.stringify(before) === JSON.stringify(payload) ? [] : [feedAccountRecord];
    });
  });

  addEffect(upsertFeedItems, async (action, { extra: { db } }) => {
    upsert(
      db,
      feedItemsSchema,
      action.payload.map((x) => ({
        id: x.id,
        payload: x.toJSON(),
      })),
    );
  });
  addEffect(removeFeedItems, async (action, { extra: { db } }) => {
    if (!action.payload.length) {
      return;
    }
    await db.delete(feedItemsSchema).where(inArray(feedItemsSchema.id, action.payload));
  });
  addEffect(upsertReceivedReactions, (action, { dispatch, extra: { db } }) => {
    commitSyncedChange(db, dispatch, (tx) => {
      upsert(
        tx,
        feedReactionsSchema,
        action.payload.map((x) => ({ id: x.id, payload: x.toJSON() })),
      );
      return toRecordIds(
        'feed.receivedReactions',
        action.payload.map((x) => x.id),
      );
    });
  });
  addEffect(setSentReaction, (action, { dispatch, extra: { db } }) => {
    commitSyncedChange(db, dispatch, (tx) => {
      upsert(tx, feedSentReactionsSchema, [{ id: action.payload.id, payload: action.payload.toJSON() }]);
      return toRecordIds('feed.sentReactions', [action.payload.id]);
    });
  });
  addEffect(removeSentReaction, (action, { dispatch, extra: { db } }) => {
    commitSyncedChange(db, dispatch, (tx) => {
      tx.delete(feedSentReactionsSchema).where(eq(feedSentReactionsSchema.id, action.payload)).run();
      return toRecordIds('feed.sentReactions', [action.payload]);
    });
  });
  // Rows are keyed by reactionId, so deleting a session's cheers has to match on the payload's eventId.
  addEffect(removeReactionsForEvents, (action, { dispatch, extra: { db } }) => {
    if (!action.payload.length) {
      return;
    }
    commitSyncedChange(db, dispatch, (tx) => {
      const received = tx
        .delete(feedReactionsSchema)
        .where(inArray(sql`json_extract(${feedReactionsSchema.payload}, '$.eventId')`, action.payload))
        .returning({ id: feedReactionsSchema.id })
        .all();
      const sent = tx
        .delete(feedSentReactionsSchema)
        .where(inArray(sql`json_extract(${feedSentReactionsSchema.payload}, '$.eventId')`, action.payload))
        .returning({ id: feedSentReactionsSchema.id })
        .all();
      return [
        ...toRecordIds(
          'feed.receivedReactions',
          received.map((x) => x.id),
        ),
        ...toRecordIds(
          'feed.sentReactions',
          sent.map((x) => x.id),
        ),
      ];
    });
  });
  addEffect(removeRevokableFollowSecret, async (action, { extra: { db } }) => {
    await db.delete(feedRevokedFollowSecretsSchema).where(eq(feedRevokedFollowSecretsSchema.secret, action.payload));
  });

  addEffect(addUnpublishedSessionId, async (action, { dispatch, extra: { db } }) => {
    await db
      .insert(feedUnpublishedSessionsSchema)
      .values([{ sessionId: action.payload }])
      .onConflictDoNothing();
    dispatch(publishUnpublishedSessions());
  });
  addEffect(removeUnpublishedSessionId, async (action, { extra: { db } }) => {
    await db.delete(feedUnpublishedSessionsSchema).where(eq(feedUnpublishedSessionsSchema.sessionId, action.payload));
  });

  addEffect(feedApiError, async (action, { dispatch, extra: { logger, tolgee } }) => {
    if (action.payload.action.payload.fromUserAction) {
      dispatch(showSnackbar({ text: tolgee.t(action.payload.messageKey) }));
    }
    logger.error(
      action.payload.messageKey + ' [msg=' + action.payload.error.message + '; type=' + action.payload.error.type + ']',
      {
        action,
        error: action.payload.error,
      },
    );
  });

  addEffect(
    createFeedIdentity,
    async (action, { cancelActiveListeners, getState, dispatch, extra: { feedIdentityService } }) => {
      cancelActiveListeners();
      await createAndStoreFeedIdentity(action, action.payload, { dispatch, getState, feedIdentityService });
    },
  );

  // Repointing the feed is destructive by nature: the account, its followers and its follow secrets
  // were all issued by the server holding them, and there is no federation to carry them across.
  addEffect(
    switchFeedBackend,
    async (action, { dispatch, stateAfterReduce, extra: { feedIdentityService, logger } }) => {
      const previous = selectFeedIdentityRemote(stateAfterReduce).match({
        success: (identity) => identity,
        error: () => undefined,
        loading: () => undefined,
        notAsked: () => undefined,
      });

      if (previous) {
        const result = await feedIdentityService.deleteFeedIdentityAsync(previous);
        // A server we can no longer reach must not strand the user on it - wipe locally regardless.
        if (result.isError() && result.error.type !== ApiErrorType.NotFound) {
          logger.warn('Could not delete the feed account on the previous backend', result.error);
        }
      }

      dispatch(clearFeedState());
      dispatch(setBackendAssignment({ feature: 'feed', backendId: action.payload.backendId }));
      if (!previous) {
        return;
      }
      dispatch(
        createFeedIdentity({
          name: previous.name,
          publishBodyweight: previous.publishBodyweight,
          publishWorkouts: previous.publishWorkouts,
          shareLiveWorkouts: previous.shareLiveWorkouts,
          fromUserAction: true,
        }),
      );
    },
  );

  addEffect(
    resetFeedAccount,
    async (action, { dispatch, getState, stateAfterReduce, extra: { feedIdentityService } }) => {
      const identityRemote = selectFeedIdentityRemote(stateAfterReduce);

      const result = await identityRemote
        .map((i) => feedIdentityService.deleteFeedIdentityAsync(i))
        .unwrapOr(Promise.resolve(ApiResult.success()));
      if (result.isError() && result.error.type !== ApiErrorType.NotFound) {
        dispatch(
          feedApiError({
            messageKey: 'feed.error.delete_account.message',
            error: result.error,
            action,
          }),
        );
        return;
      }
      if (selectOwnFeedUserId(getState()) !== identityRemote.unwrapOr(undefined)?.id) {
        return;
      }
      dispatch(clearFeedState());
      if (action.payload.createNewIdentity === false) {
        return;
      }
      dispatch(
        createFeedIdentity({
          fromUserAction: true,
          name: action.payload.newIdentity?.name,
          publishBodyweight: action.payload.newIdentity?.publishBodyweight ?? false,
          publishWorkouts: action.payload.newIdentity?.publishWorkouts ?? false,
          shareLiveWorkouts: action.payload.newIdentity?.shareLiveWorkouts ?? false,
        }),
      );
    },
  );

  addEffect(
    updateFeedIdentity,
    async (
      action,
      { stateAfterReduce, dispatch, getState, extra: { feedIdentityService }, cancelActiveListeners, signal },
    ) => {
      cancelActiveListeners();
      const before = selectFeedIdentityRemote(stateAfterReduce).unwrapOr(undefined);
      if (!before) {
        return;
      }
      const { updates } = action.payload;
      const identity = before.with(updates);
      dispatch(setIdentity(RemoteData.success(identity)));

      const result = await feedIdentityService.publishProfileAsync(identity);
      if (signal.aborted || !result.isError()) {
        return;
      }

      const isWaitingForNewAccount = selectSyncsWithOtherDevices(getState()) && !action.payload.fromUserAction;
      if (result.error.type === ApiErrorType.NotFound && !isWaitingForNewAccount) {
        dispatch(
          resetFeedAccount({
            fromUserAction: action.payload.fromUserAction,
            newIdentity: identity,
          }),
        );
      }
      dispatch(
        feedApiError({
          messageKey: 'feed.error.update_profile.message',
          error: result.error,
          action,
        }),
      );
      const current = selectFeedIdentityRemote(getState()).unwrapOr(undefined);
      if (current?.id === before.id) {
        dispatch(setIdentity(RemoteData.success(current.with(revertedFields(before, updates)))));
      }
    },
  );

  addSharedItemEffects(addEffect);
  addFeedItemEffects(addEffect);
  addInboxEffects(addEffect);
  addOutboxEffects(addEffect);
  addFriendEffects(addEffect);
  addRotationEffects(addEffect);
  addRepairEffects(addEffect);
  addReactionEffects(addEffect);
  addLiveSessionEffects(addEffect);
  addFeedHubEffects(addEffect);
}

function revertedFields(before: FeedIdentity, updates: Partial<FeedIdentity>): Partial<FeedIdentity> {
  const keys = Object.keys(updates) as (keyof FeedIdentity)[];
  return Object.fromEntries(keys.map((key) => [key, before[key]]));
}

// There was a period of time where we generated bad keys on IOS
// We can remove this code after December 2026
async function fixIosBadRSAKey(
  getState: () => RootState,
  dispatch: Dispatch,
  encryptionService: EncryptionService,
  logger: Logger,
) {
  if (Platform.OS === 'ios') {
    try {
      await selectFeedIdentityRemote(getState())
        .map((identity) =>
          encryptionService.encryptRsaOaepSha256Async(new Uint8Array([1, 2, 3]), identity.rsaKeyPair.publicKey),
        )
        .unwrapOr(Promise.resolve());
    } catch (error) {
      logger.warn('Failed to encrypt with RSA public key, generating a new one', { error });
      const newKeyPair = await encryptionService.generateRsaKeys();
      dispatch(
        updateFeedIdentity({
          updates: {
            rsaKeyPair: newKeyPair,
          },
          fromUserAction: false,
        }),
      );
    }
  }
}
