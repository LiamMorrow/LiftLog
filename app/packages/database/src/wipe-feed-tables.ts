import {
  feedFollowRequestsSchema,
  feedFriendRepairSchema,
  feedFriendsSchema,
  feedIdentitySchema,
  feedInboxQueueSchema,
  feedInboxSeenSchema,
  feedItemsSchema,
  feedOutboxSchema,
  feedReactionsSchema,
  feedRevokedFollowSecretsSchema,
  feedSentReactionsSchema,
} from './schema';
import { Database } from './database';

export function wipeFeedTables(tx: Database) {
  wipeUnsyncedFeedTables(tx);
  for (const table of [feedIdentitySchema, feedFriendsSchema, feedReactionsSchema, feedSentReactionsSchema]) {
    tx.delete(table).run();
  }
}

/** The feed tables that device sync doesn't sync. */
export function wipeUnsyncedFeedTables(tx: Database) {
  for (const table of [
    feedFollowRequestsSchema,
    feedItemsSchema,
    feedRevokedFollowSecretsSchema,
    feedOutboxSchema,
    feedInboxQueueSchema,
    feedInboxSeenSchema,
    feedFriendRepairSchema,
  ]) {
    tx.delete(table).run();
  }
}
