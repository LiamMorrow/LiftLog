import { Database } from './database';
import { inArray } from 'drizzle-orm';
import { upsert } from './helpers';
import { feedFriendsSchema, feedRevokedFollowSecretsSchema } from './schema';
import { Friend } from '@liftlog/models/feed-models';
import { friendMigrations } from '@liftlog/models/storage/versions/migrations';
import { AnyVersionFriendJSON } from '@liftlog/models/storage/versions/any';

export function readFriends(db: Database): Friend[] {
  return db
    .select()
    .from(feedFriendsSchema)
    .all()
    .map((x) => Friend.fromJSON(friendMigrations.migrate(x.payload)));
}

export function writeFriends(db: Database, friends: Friend[]) {
  upsert<AnyVersionFriendJSON, string>(
    db,
    feedFriendsSchema,
    friends.map((friend) => ({ id: friend.id, payload: friend.toJSON() })),
  );
}

export function deleteFriends(db: Database, ids: string[]) {
  if (ids.length) {
    db.delete(feedFriendsSchema).where(inArray(feedFriendsSchema.id, ids)).run();
  }
}

export function queueFollowSecretRevocationsIn(db: Database, secrets: string[]) {
  if (secrets.length) {
    db.insert(feedRevokedFollowSecretsSchema)
      .values(secrets.map((secret) => ({ secret })))
      .onConflictDoNothing()
      .run();
  }
}
