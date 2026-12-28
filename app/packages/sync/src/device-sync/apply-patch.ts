import type { DeviceSyncFeedAccount, DeviceSyncPatch } from '@liftlog/models/device-sync-models';
import type { AesKey } from '@liftlog/models/encryption-models';
import { Instant } from '@js-joda/core';
import type { Database } from '@liftlog/database/database';
import { findLostFeedKey, readFeedAccount, withoutOldChanges, writePatch } from '../db/device-sync-records';
import { upsert } from '@liftlog/database/helpers';
import { feedIdentitySchema } from '@liftlog/database/schema';
import { readSyncedWorkoutId } from '../db/synced-workout';

export interface AppliedPatch {
  /** The changes that won against the changes on this device. */
  changes: DeviceSyncPatch;
  previousSyncedWorkoutId: string | undefined;
  previousFeedAccount: DeviceSyncFeedAccount | undefined;
  /** The feed needs a new key, because another device replaced the key that this device generated. */
  hasLostFeedKey: boolean;
}

/** Saves the changes that win against the changes on this device. */
export function applyPatch(db: Database, patch: DeviceSyncPatch, ownDeviceSyncId: string): AppliedPatch {
  const changes = withoutOldChanges(db, patch);
  const previousSyncedWorkoutId = readSyncedWorkoutId(db);
  const previousFeedAccount = readFeedAccount(db);
  const lostFeedKey = findLostFeedKey(db, changes, ownDeviceSyncId);
  db.transaction((tx) => {
    writePatch(tx, changes);
    if (lostFeedKey) {
      addPreviousFeedKey(tx, lostFeedKey);
    }
  });
  return { changes, previousSyncedWorkoutId, previousFeedAccount, hasLostFeedKey: lostFeedKey !== undefined };
}

function addPreviousFeedKey(tx: Database, key: AesKey) {
  const identity = readFeedAccount(tx)?.identity;
  if (identity) {
    const previousAesKeys = [{ key, supersededAt: Instant.now() }, ...identity.previousAesKeys];
    upsert(tx, feedIdentitySchema, [{ id: 0, payload: identity.with({ previousAesKeys }).toJSON() }]);
  }
}
