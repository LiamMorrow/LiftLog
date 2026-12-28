import {
  readFeedBackend,
  readLiftLogBackendId,
  writeBackend,
  writeBackendAssignment,
} from '@liftlog/database/backends';
import { deleteFriends, writeFriends } from '@liftlog/database/feed-friends';
import { readPayload, upsert } from '@liftlog/database/helpers';
import { readActiveProgramId, readProgram, setActiveProgram, writeProgram } from '@liftlog/database/programs';
import { deleteFriendRepairs } from '@liftlog/database/feed-friend-repair';
import { deleteOutboxMessagesTo } from '@liftlog/database/feed-outbox';
import {
  deviceSyncReceiversSchema,
  deviceSyncRecordsSchema,
  deviceSyncSchema,
  deviceSyncUnsentRecordsSchema,
  exercisesSchema,
  feedFriendsSchema,
  feedIdentitySchema,
  feedReactionsSchema,
  feedSentReactionsSchema,
  feedUnpublishedSessionsSchema,
  programsSchema,
  recordedExercisesSchema,
  sessionLegacySchema,
  sessionsSchema,
} from '@liftlog/database/schema';
import {
  deleteSession,
  isNotSyncedWorkout,
  readInactiveSessionIds,
  readSession,
  writeSession,
} from '@liftlog/database/sessions';
import { readSyncedWorkoutId, writeSyncedWorkoutId } from './synced-workout';
import { wipeFeedTables, wipeUnsyncedFeedTables } from '@liftlog/database/wipe-feed-tables';
import { builtInBackendId } from '@liftlog/models/backend';
import {
  Changed,
  ChangedRecord,
  DeviceSyncFeedAccount,
  DeviceSyncFeedPatch,
  DeviceSyncPatch,
  DeviceSyncReceiver,
  DeviceSyncRecordType,
  DeviceSyncRecordVersions,
  RecordVersion,
} from '@liftlog/models/device-sync-models';
import { fromExerciseDescriptorJSON, toExerciseDescriptorJSON } from '@liftlog/models/exercise-models';
import { equalBytes, FeedIdentity, Friend, ReceivedReaction, SentReaction } from '@liftlog/models/feed-models';
import { Session } from '@liftlog/models/session-models';
import {
  exerciseDescriptorMigrations,
  feedIdentityMigrations,
  friendMigrations,
  receivedReactionMigrations,
  sentReactionMigrations,
} from '@liftlog/models/storage/versions/migrations';
import { uuid } from '@liftlog/models/utils/uuid';
import { Instant } from '@js-joda/core';
import { and, asc, count, desc, eq, ne, notInArray, or } from 'drizzle-orm';
import { Database } from '@liftlog/database/database';
import Enumerable from 'linq';

const RecordsPerPatch = 50;
const RowsPerInsert = 500;
const SingleRecordId = 'current';

export interface SyncedRecordId {
  type: DeviceSyncRecordType;
  id: string;
}

export const activeSessionRecord: SyncedRecordId = { type: 'activeSessionId', id: SingleRecordId };
export const activeProgramRecord: SyncedRecordId = { type: 'activeProgramId', id: SingleRecordId };
export const feedAccountRecord: SyncedRecordId = { type: 'feed.account', id: SingleRecordId };

export function readFeedAccount(db: Database): DeviceSyncFeedAccount | undefined {
  const row = db.select().from(feedIdentitySchema).get();
  const backend = readFeedBackend(db);
  return row && backend
    ? new DeviceSyncFeedAccount(FeedIdentity.fromJSON(feedIdentityMigrations.migrate(row.payload)), backend)
    : undefined;
}

type RecordReceiver = Pick<DeviceSyncReceiver, 'deviceSyncId' | 'syncsFeed'>;

export function isSyncedWith({ syncsFeed }: RecordReceiver, type: DeviceSyncRecordType): boolean {
  return syncsFeed || !type.startsWith('feed.');
}

/** Returns true if there is another device to send the changes to. */
export function recordChanges(tx: Database, records: SyncedRecordId[]): boolean {
  const device = tx.select().from(deviceSyncSchema).get();
  if (!device || !records.length || device.pairingState?.type === 'receiving-initial-sync') {
    return false;
  }
  const receivers = tx.select().from(deviceSyncReceiversSchema).all();
  for (const record of records) {
    const changedAt = getNextChangedAt(tx, record);
    writeRecordVersion(tx, record, changedAt, device.deviceSyncId);
    const changedAtMs = changedAt.toEpochMilli();
    for (const receiver of receivers.filter((x) => isSyncedWith(x, record.type))) {
      tx.insert(deviceSyncUnsentRecordsSchema)
        .values({ receiverDeviceSyncId: receiver.deviceSyncId, type: record.type, id: record.id, changedAtMs })
        .onConflictDoUpdate({
          target: [
            deviceSyncUnsentRecordsSchema.receiverDeviceSyncId,
            deviceSyncUnsentRecordsSchema.type,
            deviceSyncUnsentRecordsSchema.id,
          ],
          set: { changedAtMs },
        })
        .run();
    }
  }
  return receivers.length > 0;
}

/** Later than the last change to the record, even if the clock of this device is behind. */
export function getNextChangedAt(db: Database, record: SyncedRecordId): Instant {
  const lastChangedAtMs = readRecordVersion(db, record)?.changedAtMs ?? 0;
  return Instant.ofEpochMilli(Math.max(Instant.now().toEpochMilli(), lastChangedAtMs + 1));
}

interface StoredVersion {
  changedAtMs: number;
  changedBy: string;
}

function isNewerVersion(version: StoredVersion, otherVersion: StoredVersion | undefined): boolean {
  return (
    !otherVersion ||
    version.changedAtMs > otherVersion.changedAtMs ||
    (version.changedAtMs === otherVersion.changedAtMs && version.changedBy > otherVersion.changedBy)
  );
}

/** Also true for a record that was deleted. */
export function hasRecordVersion(db: Database, record: SyncedRecordId): boolean {
  return readRecordVersion(db, record) !== undefined;
}

function readRecordVersion(db: Database, { type, id }: SyncedRecordId) {
  return db
    .select()
    .from(deviceSyncRecordsSchema)
    .where(and(eq(deviceSyncRecordsSchema.type, type), eq(deviceSyncRecordsSchema.id, id)))
    .get();
}

/** Call this when a session is finished or deleted. Returns the records that changed. */
export function endSyncedWorkout(tx: Database, sessionId: string): SyncedRecordId[] {
  if (readSyncedWorkoutId(tx) !== sessionId) {
    return [];
  }
  writeSyncedWorkoutId(tx, undefined);
  return [activeSessionRecord];
}

export function isChangedByAnotherDevice(db: Database, record: SyncedRecordId): boolean {
  const device = db.select({ id: deviceSyncSchema.deviceSyncId }).from(deviceSyncSchema).get();
  const version = readRecordVersion(db, record);
  return !!device && !!version && version.changedBy !== device.id;
}

function writeRecordVersion(tx: Database, { type, id }: SyncedRecordId, changedAt: Instant, changedBy: string) {
  const version = { changedAtMs: changedAt.toEpochMilli(), changedBy };
  tx.insert(deviceSyncRecordsSchema)
    .values({ type, id, ...version })
    .onConflictDoUpdate({ target: [deviceSyncRecordsSchema.type, deviceSyncRecordsSchema.id], set: version })
    .run();
}

/** Marks every record on this device as unsent to the receiver, except the workout in progress. */
export function queueAllRecords(tx: Database, receiver: RecordReceiver, ownDeviceSyncId: string) {
  addMissingVersions(tx, readRecordIds(tx), ownDeviceSyncId);
  queueRecords(tx, receiver, tx.select().from(deviceSyncRecordsSchema).all());
}

/** The names of the exercises in the sessions that were not in the initial sync. */
export function readKeptExerciseNames(db: Database): string[] {
  const isSession = eq(deviceSyncRecordsSchema.type, 'sessions');
  const receivedIds = db.select({ id: deviceSyncRecordsSchema.id }).from(deviceSyncRecordsSchema).where(isSession);
  return db
    .selectDistinct({ name: recordedExercisesSchema.name })
    .from(recordedExercisesSchema)
    .where(notInArray(recordedExercisesSchema.sessionId, receivedIds))
    .all()
    .map((x) => x.name);
}

/** Marks the sessions and exercises that were not in the initial sync as unsent to every receiver. */
export function queueKeptRecords(tx: Database, ownDeviceSyncId: string) {
  const recordIds = [
    ...toRecordIds('sessions', readInactiveSessionIds(tx)),
    ...toRecordIds('exercises', readIds(tx, exercisesSchema)),
  ];
  addMissingVersions(tx, recordIds, ownDeviceSyncId);
  const isOwnRecord = eq(deviceSyncRecordsSchema.changedBy, ownDeviceSyncId);
  const keptRecords = tx.select().from(deviceSyncRecordsSchema).where(isOwnRecord).all();
  const receivers = tx.select().from(deviceSyncReceiversSchema).all();
  receivers.forEach((x) => queueRecords(tx, x, keptRecords));
}

/** These versions lose against any change. */
function addMissingVersions(tx: Database, records: SyncedRecordId[], ownDeviceSyncId: string) {
  const neverChanged = { changedAtMs: Instant.EPOCH.toEpochMilli(), changedBy: ownDeviceSyncId };
  for (const rows of inInsertSizes(records)) {
    tx.insert(deviceSyncRecordsSchema)
      .values(rows.map((x) => ({ ...x, ...neverChanged })))
      .onConflictDoNothing()
      .run();
  }
}

/** Marks every record that the receiver doesn't have, or has an older version of, as unsent. */
export function queueRecordsToRepair(
  tx: Database,
  receiver: RecordReceiver,
  receiverVersions: DeviceSyncRecordVersions['versions'],
) {
  for (const [type, versions] of Object.entries(receiverVersions)) {
    const versionsById = new Map(
      versions.map(({ id, changedAt, changedBy }) => [id, { changedAtMs: changedAt.toEpochMilli(), changedBy }]),
    );
    const isType = eq(deviceSyncRecordsSchema.type, type as DeviceSyncRecordType);
    const records = tx.select().from(deviceSyncRecordsSchema).where(isType).all();
    const recordsToRepair = records.filter((x) => isNewerVersion(x, versionsById.get(x.id)));
    queueRecords(tx, receiver, recordsToRepair);
  }
}

function queueRecords(
  tx: Database,
  receiver: RecordReceiver,
  records: (typeof deviceSyncRecordsSchema.$inferSelect)[],
) {
  const receiverDeviceSyncId = receiver.deviceSyncId;
  for (const rows of inInsertSizes(records.filter((x) => isSyncedWith(receiver, x.type)))) {
    tx.insert(deviceSyncUnsentRecordsSchema)
      .values(rows.map(({ type, id, changedAtMs }) => ({ receiverDeviceSyncId, type, id, changedAtMs })))
      .onConflictDoNothing()
      .run();
  }
}

/** The versions are ordered by id, because the drift check compares hashes of them. */
export function readRecordVersions(db: Database, options: SendOptions): Record<DeviceSyncRecordType, RecordVersion[]> {
  const { type, id } = deviceSyncRecordsSchema;
  const rows = db
    .select()
    .from(deviceSyncRecordsSchema)
    .where(or(ne(type, 'sessions'), notInArray(id, selectUnsharedWorkoutId(db, options))))
    .orderBy(asc(id))
    .all();
  const versionsOfType = (recordType: DeviceSyncRecordType) =>
    rows
      .filter((x) => x.type === recordType)
      .map((x) => new RecordVersion(x.id, Instant.ofEpochMilli(x.changedAtMs), x.changedBy));
  return {
    sessions: versionsOfType('sessions'),
    activeSessionId: versionsOfType('activeSessionId'),
    exercises: versionsOfType('exercises'),
    programs: versionsOfType('programs'),
    activeProgramId: versionsOfType('activeProgramId'),
    'feed.account': versionsOfType('feed.account'),
    'feed.friends': versionsOfType('feed.friends'),
    'feed.receivedReactions': versionsOfType('feed.receivedReactions'),
    'feed.sentReactions': versionsOfType('feed.sentReactions'),
  };
}

function inInsertSizes<T>(rows: T[]): T[][] {
  return Enumerable.from(rows).buffer(RowsPerInsert).toArray();
}

function readRecordIds(db: Database): SyncedRecordId[] {
  return [
    ...toRecordIds('sessions', readInactiveSessionIds(db)),
    activeSessionRecord,
    ...toRecordIds('exercises', readIds(db, exercisesSchema)),
    ...toRecordIds('programs', readIds(db, programsSchema)),
    ...(readActiveProgramId(db) ? [activeProgramRecord] : []),
    ...readFeedRecordIds(db),
  ];
}

export function readFeedRecordIds(db: Database): SyncedRecordId[] {
  return [
    ...(readFeedAccount(db) ? [feedAccountRecord] : []),
    ...toRecordIds('feed.friends', readIds(db, feedFriendsSchema)),
    ...toRecordIds('feed.receivedReactions', readIds(db, feedReactionsSchema)),
    ...toRecordIds('feed.sentReactions', readIds(db, feedSentReactionsSchema)),
  ];
}

export function toRecordIds(type: DeviceSyncRecordType, ids: string[]): SyncedRecordId[] {
  return ids.map((id) => ({ type, id }));
}

export function uniqueRecordIds(records: SyncedRecordId[]): SyncedRecordId[] {
  return [...new Map(records.map((x) => [`${x.type}:${x.id}`, x])).values()];
}

function readIds(
  db: Database,
  schema:
    | typeof exercisesSchema
    | typeof programsSchema
    | typeof feedFriendsSchema
    | typeof feedReactionsSchema
    | typeof feedSentReactionsSchema,
): string[] {
  return db
    .select({ id: schema.id })
    .from(schema)
    .all()
    .map((x) => x.id);
}

interface UnsentRecord extends SyncedRecordId {
  changedAtMs: number;
  changedBy: string;
  unsentChangedAtMs: number;
}

interface SendOptions {
  isLiveSyncOn: boolean;
  /** Sent in place of the stored session, because the database doesn't store running timers. */
  openWorkout?: Session | undefined;
}

/** Without live sync, the workout in progress on this device is only sent once it is finished. */
function selectUnsharedWorkoutId(db: Database, { isLiveSyncOn }: SendOptions) {
  return db
    .select({ id: sessionsSchema.id })
    .from(sessionsSchema)
    .where(and(eq(sessionsSchema.active, true), isLiveSyncOn ? isNotSyncedWorkout : undefined));
}

function isReadyToSend(db: Database, receiverDeviceSyncId: string, options: SendOptions) {
  return and(
    eq(deviceSyncUnsentRecordsSchema.receiverDeviceSyncId, receiverDeviceSyncId),
    or(
      ne(deviceSyncUnsentRecordsSchema.type, 'sessions'),
      notInArray(deviceSyncUnsentRecordsSchema.id, selectUnsharedWorkoutId(db, options)),
    ),
  );
}

export function countRecordsToSend(db: Database, receiverDeviceSyncId: string, options: SendOptions): number {
  const row = db
    .select({ count: count() })
    .from(deviceSyncUnsentRecordsSchema)
    .where(isReadyToSend(db, receiverDeviceSyncId, options))
    .get();
  return row?.count ?? 0;
}

export function readNextPatch(
  db: Database,
  receiverDeviceSyncId: string,
  options: SendOptions,
  initialSync?: { recordCount: number },
): { patch: DeviceSyncPatch; records: UnsentRecord[] } {
  const records = db
    .select({
      type: deviceSyncRecordsSchema.type,
      id: deviceSyncRecordsSchema.id,
      changedAtMs: deviceSyncRecordsSchema.changedAtMs,
      changedBy: deviceSyncRecordsSchema.changedBy,
      unsentChangedAtMs: deviceSyncUnsentRecordsSchema.changedAtMs,
    })
    .from(deviceSyncUnsentRecordsSchema)
    .innerJoin(
      deviceSyncRecordsSchema,
      and(
        eq(deviceSyncRecordsSchema.type, deviceSyncUnsentRecordsSchema.type),
        eq(deviceSyncRecordsSchema.id, deviceSyncUnsentRecordsSchema.id),
      ),
    )
    .where(isReadyToSend(db, receiverDeviceSyncId, options))
    // Plans have to arrive before activeProgramId, because the receiver can't activate a plan it doesn't have.
    .orderBy(desc(deviceSyncUnsentRecordsSchema.type), desc(deviceSyncUnsentRecordsSchema.id))
    .limit(RecordsPerPatch)
    .all();
  if (!initialSync) {
    return { patch: readPatch(db, records, options), records };
  }
  const remainingCount = countRecordsToSend(db, receiverDeviceSyncId, options) - records.length;
  const patch = readPatch(db, records, options, {
    isEndOfInitialSync: remainingCount === 0,
    initialSyncProgress: remainingCount === 0 ? 1 : Math.max(0, 1 - remainingCount / initialSync.recordCount),
  });
  return { patch, records };
}

function readPatch(
  db: Database,
  records: UnsentRecord[],
  { openWorkout }: SendOptions,
  initialSync?: Pick<DeviceSyncPatch, 'isEndOfInitialSync' | 'initialSyncProgress'>,
): DeviceSyncPatch {
  const readRecords = <T>(type: DeviceSyncRecordType, readValue: (id: string) => T | undefined) =>
    records
      .filter((x) => x.type === type)
      .map(
        ({ id, changedAtMs, changedBy }) =>
          new ChangedRecord<T>(id, readValue(id) ?? 'deleted', Instant.ofEpochMilli(changedAtMs), changedBy),
      );
  const readSingleRecord = <T>(type: DeviceSyncRecordType, readValue: () => T) => {
    const record = records.find((x) => x.type === type);
    return record && new Changed(readValue(), Instant.ofEpochMilli(record.changedAtMs), record.changedBy);
  };

  const activeProgramId = readActiveProgramId(db);
  const feedAccount = readFeedAccount(db);
  const isFeedAccountDeleted = !db.select().from(feedIdentitySchema).get();
  const hasFeedRecords = records.some((x) => x.type.startsWith('feed.'));
  return new DeviceSyncPatch({
    sessions: readRecords('sessions', (id) => (openWorkout?.id === id ? openWorkout : readSession(db, id))),
    activeSessionId: readSingleRecord('activeSessionId', () => readSyncedWorkoutId(db)),
    exercises: readRecords('exercises', (id) => {
      const payload = readPayload(db, exercisesSchema, id);
      return payload && fromExerciseDescriptorJSON(exerciseDescriptorMigrations.migrate(payload));
    }),
    programs: readRecords('programs', (id) => readProgram(db, id)),
    activeProgramId: activeProgramId ? readSingleRecord('activeProgramId', () => activeProgramId) : undefined,
    feed: hasFeedRecords
      ? new DeviceSyncFeedPatch({
          account:
            feedAccount || isFeedAccountDeleted
              ? readSingleRecord('feed.account', () => feedAccount ?? 'deleted')
              : undefined,
          friends: readRecords('feed.friends', (id) => {
            const payload = readPayload(db, feedFriendsSchema, id);
            return payload && Friend.fromJSON(friendMigrations.migrate(payload));
          }),
          receivedReactions: readRecords('feed.receivedReactions', (id) => {
            const payload = readPayload(db, feedReactionsSchema, id);
            return payload && ReceivedReaction.fromJSON(receivedReactionMigrations.migrate(payload));
          }),
          sentReactions: readRecords('feed.sentReactions', (id) => {
            const payload = readPayload(db, feedSentReactionsSchema, id);
            return payload && SentReaction.fromJSON(sentReactionMigrations.migrate(payload));
          }),
        })
      : undefined,
    ...initialSync,
  });
}

/** Keeps a record that has changed since the patch was built, because the receiver still needs the change. */
export function deleteUnsentRecords(tx: Database, receiverDeviceSyncId: string, records: UnsentRecord[]) {
  for (const { type, id, unsentChangedAtMs } of records) {
    tx.delete(deviceSyncUnsentRecordsSchema)
      .where(
        and(
          eq(deviceSyncUnsentRecordsSchema.receiverDeviceSyncId, receiverDeviceSyncId),
          eq(deviceSyncUnsentRecordsSchema.type, type),
          eq(deviceSyncUnsentRecordsSchema.id, id),
          eq(deviceSyncUnsentRecordsSchema.changedAtMs, unsentChangedAtMs),
        ),
      )
      .run();
  }
}

export function deleteSyncedDataExceptSessions(tx: Database) {
  tx.delete(sessionLegacySchema).run();
  tx.delete(exercisesSchema).run();
  tx.delete(programsSchema).run();
  wipeFeedTables(tx);
  tx.delete(feedUnpublishedSessionsSchema).run();
  tx.delete(deviceSyncUnsentRecordsSchema).run();
  tx.delete(deviceSyncRecordsSchema).run();
}

/** Leaves out every record that has a later change on this device. */
export function withoutOldChanges(db: Database, patch: DeviceSyncPatch): DeviceSyncPatch {
  const isNewer = (record: SyncedRecordId, { changedAt, changedBy }: { changedAt: Instant; changedBy: string }) => {
    return isNewerVersion({ changedAtMs: changedAt.toEpochMilli(), changedBy }, readRecordVersion(db, record));
  };
  const newerRecords = <T>(type: DeviceSyncRecordType, records: ChangedRecord<T>[]) =>
    records.filter((x) => isNewer({ type, id: x.id }, x));
  const newerSingleRecord = <T>(type: DeviceSyncRecordType, record: Changed<T> | undefined) =>
    record && isNewer({ type, id: SingleRecordId }, record) ? record : undefined;

  return new DeviceSyncPatch({
    sessions: newerRecords('sessions', patch.sessions),
    activeSessionId: newerSingleRecord('activeSessionId', patch.activeSessionId),
    exercises: newerRecords('exercises', patch.exercises),
    programs: newerRecords('programs', patch.programs),
    activeProgramId: newerSingleRecord('activeProgramId', patch.activeProgramId),
    feed:
      patch.feed &&
      new DeviceSyncFeedPatch({
        account: newerSingleRecord('feed.account', patch.feed.account),
        friends: newerRecords('feed.friends', patch.feed.friends),
        receivedReactions: newerRecords('feed.receivedReactions', patch.feed.receivedReactions),
        sentReactions: newerRecords('feed.sentReactions', patch.feed.sentReactions),
      }),
    isEndOfInitialSync: patch.isEndOfInitialSync,
  });
}

/**
 * The feed key that this device generated, if another device generated a different key at the same time and the
 * other key won.
 */
export function findLostFeedKey(db: Database, patch: DeviceSyncPatch, ownDeviceSyncId: string) {
  const current = readFeedAccount(db)?.identity;
  const incoming = patch.feed?.account?.value;
  if (!current || !incoming || incoming === 'deleted' || incoming.identity.id !== current.id) {
    return undefined;
  }
  const incomingKeys = [incoming.identity.aesKey, ...incoming.identity.previousAesKeys.map((x) => x.key)];
  const isKnownKey = incomingKeys.some((x) => equalBytes(x.value, current.aesKey.value));
  const isOwnChange = readRecordVersion(db, feedAccountRecord)?.changedBy === ownDeviceSyncId;
  return isOwnChange && !isKnownKey ? current.aesKey : undefined;
}

/** Writes every record without checking for conflicts. */
export function writePatch(tx: Database, patch: DeviceSyncPatch) {
  writeRecords(patch.sessions, {
    write: (_, session) => writeSession(tx, session),
    remove: (id) => deleteSession(tx, id),
  });
  writeRecords(patch.exercises, {
    write: (id, exercise) => upsert(tx, exercisesSchema, [{ id, payload: toExerciseDescriptorJSON(exercise) }]),
    remove: (id) => tx.delete(exercisesSchema).where(eq(exercisesSchema.id, id)).run(),
  });
  writeRecords(patch.programs, {
    write: (id, program) => writeProgram(tx, id, program),
    remove: (id) => tx.delete(programsSchema).where(eq(programsSchema.id, id)).run(),
  });
  const activeProgramId = patch.activeProgramId?.value;
  const hasActiveProgram = !!activeProgramId && !!readProgram(tx, activeProgramId);
  if (hasActiveProgram) {
    setActiveProgram(tx, activeProgramId);
  }
  if (patch.activeSessionId) {
    writeSyncedWorkoutId(tx, patch.activeSessionId.value);
  }
  if (patch.feed) {
    writeFeedPatch(tx, patch.feed);
  }
  writeRecordVersions(tx, patch, { hasActiveProgram });
}

function writeFeedPatch(tx: Database, feed: DeviceSyncFeedPatch) {
  if (feed.account) {
    writeFeedAccount(tx, feed.account.value);
  }
  writeRecords(feed.friends, {
    write: (_, friend) => writeFriends(tx, [friend]),
    remove: (id) => {
      deleteFriends(tx, [id]);
      deleteFriendRepairs(tx, [id]);
      deleteOutboxMessagesTo(tx, id);
    },
  });
  writeRecords(feed.receivedReactions, {
    write: (id, reaction) => upsert(tx, feedReactionsSchema, [{ id, payload: reaction.toJSON() }]),
    remove: (id) => tx.delete(feedReactionsSchema).where(eq(feedReactionsSchema.id, id)).run(),
  });
  writeRecords(feed.sentReactions, {
    write: (id, reaction) => upsert(tx, feedSentReactionsSchema, [{ id, payload: reaction.toJSON() }]),
    remove: (id) => tx.delete(feedSentReactionsSchema).where(eq(feedSentReactionsSchema.id, id)).run(),
  });
}

function writeFeedAccount(tx: Database, account: DeviceSyncFeedAccount | 'deleted') {
  if (account === 'deleted' || account.identity.id !== readFeedAccount(tx)?.identity.id) {
    wipeUnsyncedFeedTables(tx);
  }
  if (account === 'deleted') {
    tx.delete(feedIdentitySchema).run();
    return;
  }
  upsert(tx, feedIdentitySchema, [{ id: 0, payload: account.identity.toJSON() }]);
  if (account.backend.type === 'built-in') {
    writeBackendAssignment(tx, 'feed', builtInBackendId);
    return;
  }
  const { name, url, headers } = account.backend;
  const backendId = readLiftLogBackendId(tx, url) ?? uuid();
  writeBackend(tx, { id: backendId, name, url, headers, kind: 'liftlog' });
  writeBackendAssignment(tx, 'feed', backendId);
}

function writeRecords<T>(
  records: ChangedRecord<T>[],
  { write, remove }: { write: (id: string, value: T) => void; remove: (id: string) => void },
) {
  for (const { id, value } of records) {
    if (value === 'deleted') {
      remove(id);
    } else {
      write(id, value);
    }
  }
}

function writeRecordVersions(
  tx: Database,
  patch: DeviceSyncPatch,
  { hasActiveProgram }: { hasActiveProgram: boolean },
) {
  const writeVersions = <T>(type: DeviceSyncRecordType, records: ChangedRecord<T>[] = []) =>
    records.forEach(({ id, changedAt, changedBy }) => writeRecordVersion(tx, { type, id }, changedAt, changedBy));
  const writeSingleVersion = <T>(type: DeviceSyncRecordType, record: Changed<T> | undefined) => {
    if (record) {
      writeRecordVersion(tx, { type, id: SingleRecordId }, record.changedAt, record.changedBy);
    }
  };
  writeVersions('sessions', patch.sessions);
  writeSingleVersion('activeSessionId', patch.activeSessionId);
  writeVersions('exercises', patch.exercises);
  writeVersions('programs', patch.programs);
  writeSingleVersion('activeProgramId', hasActiveProgram ? patch.activeProgramId : undefined);
  writeSingleVersion('feed.account', patch.feed?.account);
  writeVersions('feed.friends', patch.feed?.friends);
  writeVersions('feed.receivedReactions', patch.feed?.receivedReactions);
  writeVersions('feed.sentReactions', patch.feed?.sentReactions);
}
