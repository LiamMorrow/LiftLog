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
} from '@/db/schema';
import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

export function wipeFeedTables(tx: ExpoSQLiteDatabase) {
  wipeUnsyncedFeedTables(tx);
  for (const table of [feedIdentitySchema, feedFriendsSchema, feedReactionsSchema, feedSentReactionsSchema]) {
    tx.delete(table).run();
  }
}

/** The feed tables that device sync doesn't sync. */
export function wipeUnsyncedFeedTables(tx: ExpoSQLiteDatabase) {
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
