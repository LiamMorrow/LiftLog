import {
  enqueueDeviceSyncMessage,
  writeDeviceSyncReceiver,
  writeFeedAccountToDelete,
  writePairingState,
} from '../db/device-sync';
import {
  deleteSyncedDataExceptSessions,
  hasRecordVersion,
  queueKeptRecords,
  readFeedAccount,
  readKeptExerciseNames,
  withoutOldChanges,
  writePatch,
} from '../db/device-sync-records';
import { upsert } from '@liftlog/database/helpers';
import { setActiveProgram } from '@liftlog/database/programs';
import { deviceSyncInboxQueueSchema, exercisesSchema } from '@liftlog/database/schema';
import {
  deleteAllSessions,
  deleteSession,
  readActiveSession,
  setActiveSession,
  writeSession,
} from '@liftlog/database/sessions';
import {
  DeviceSyncMessage,
  DeviceSyncMessageContents,
  DeviceSyncPairingResult,
} from '@liftlog/models/device-sync-models';
import { ExerciseDescriptor, toExerciseDescriptorJSON } from '@liftlog/models/exercise-models';
import { findDescriptorByName, indexDescriptorsByName } from '@liftlog/models/exercise-descriptor-index';
import { deviceSyncMessageMigrations } from '@liftlog/models/storage/versions/migrations';
import { UnsupportedVersionError } from '@liftlog/models/storage/versions/migrations/migrator';
import { Instant, OffsetDateTime } from '@js-joda/core';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Database } from '@liftlog/database/database';
import { readExercises } from '@liftlog/database/exercises';
import type { DeviceSyncHost } from './host';

type ExerciseRecord = Record<string, ExerciseDescriptor>;

export function isEndOfInitialSyncQueued(host: DeviceSyncHost): boolean {
  const { pairingState } = host.state.get();
  if (pairingState.type !== 'receiving-initial-sync') {
    return false;
  }
  const isEndPatch = eq(sql`json_extract(${deviceSyncInboxQueueSchema.payload}, '$.contents.isEndOfInitialSync')`, 1);
  const endPatch = host.db
    .select({ seq: deviceSyncInboxQueueSchema.seq })
    .from(deviceSyncInboxQueueSchema)
    .where(and(isMessageFrom(pairingState.senderDeviceSyncId, 'patch'), isEndPatch))
    .get();
  return endPatch !== undefined;
}

export function readInitialSyncProgress(db: Database, senderDeviceSyncId: string): number {
  const latestPatch = db
    .select({
      progress: sql<
        number | null
      >`json_extract(${deviceSyncInboxQueueSchema.payload}, '$.contents.initialSyncProgress')`,
    })
    .from(deviceSyncInboxQueueSchema)
    .where(isMessageFrom(senderDeviceSyncId, 'patch'))
    .orderBy(desc(deviceSyncInboxQueueSchema.seq))
    .limit(1)
    .get();
  return latestPatch?.progress ?? 0;
}

/**
 * Replaces the data on this device once the whole initial sync has arrived. Only call this after fetching the
 * whole inbox, because the hub can deliver the last patch before an earlier patch.
 */
export function receiveInitialSync(host: DeviceSyncHost) {
  const { identity, pairingState, removedDeviceSyncIds } = host.state.get();
  if (
    !identity ||
    pairingState.type !== 'receiving-initial-sync' ||
    !pairingState.isConnectionConfirmed ||
    !isEndOfInitialSyncQueued(host)
  ) {
    return;
  }
  try {
    const devicesToIgnore = [identity.deviceSyncId, ...removedDeviceSyncIds];
    const builtInExercises = host.device.getBuiltInExercises();
    replaceData(host.db, identity.deviceSyncId, pairingState, { devicesToIgnore, builtInExercises });
  } catch (error) {
    host.logger.error('Could not save the initial sync', error);
    host.state.update({ pairingError: error instanceof UnsupportedVersionError ? 'update-required' : 'copy-failed' });
    return;
  }
  host.events.onInitialSyncReceived();
}

function replaceData(
  db: Database,
  ownDeviceSyncId: string,
  { senderDeviceSyncId, keepsWorkouts }: { senderDeviceSyncId: string; keepsWorkouts: boolean },
  { devicesToIgnore, builtInExercises }: { devicesToIgnore: string[]; builtInExercises: ExerciseRecord },
) {
  db.transaction((tx) => {
    const previousFeedAccount = readFeedAccount(tx);
    const previousExercises = readExercises(tx);
    if (keepsWorkouts) {
      endWorkoutInProgress(tx);
    } else {
      deleteAllSessions(tx);
    }
    deleteSyncedDataExceptSessions(tx);

    let activeProgramId: string | undefined;
    takeQueuedMessages(tx, senderDeviceSyncId, 'patch', (contents) => {
      if (contents.type === 'patch') {
        writePatch(tx, withoutOldChanges(tx, contents));
        activeProgramId = contents.activeProgramId?.value ?? activeProgramId;
      }
    });
    if (activeProgramId) {
      setActiveProgram(tx, activeProgramId);
    }

    takeQueuedMessages(tx, senderDeviceSyncId, 'addDevice', (contents) => {
      if (contents.type === 'addDevice' && !devicesToIgnore.includes(contents.deviceSyncId)) {
        const { deviceSyncId, deviceName, encryptionKey, syncsFeed } = contents;
        writeDeviceSyncReceiver(tx, {
          deviceSyncId,
          name: deviceName,
          aesKey: encryptionKey,
          lastHeardFromAt: Instant.now(),
          syncsFeed,
        });
      }
    });

    if (previousFeedAccount && previousFeedAccount.identity.id !== readFeedAccount(tx)?.identity.id) {
      const { identity, backend } = previousFeedAccount;
      writeFeedAccountToDelete(tx, { id: identity.id, password: identity.password, backend });
    }
    if (keepsWorkouts) {
      keepUsedExercises(tx, previousExercises, builtInExercises);
      queueKeptRecords(tx, ownDeviceSyncId);
    }
    enqueueDeviceSyncMessage(tx, senderDeviceSyncId, new DeviceSyncPairingResult('copied'));
    writePairingState(tx, undefined);
  });
}

/** Keeps the custom exercises that the kept workouts use, unless there is another exercise with the same name. */
function keepUsedExercises(tx: Database, previousExercises: ExerciseRecord, builtInExercises: ExerciseRecord) {
  const previousExercisesByName = indexDescriptorsByName(previousExercises);
  const exercisesByName = indexDescriptorsByName({ ...builtInExercises, ...readExercises(tx) });
  for (const name of readKeptExerciseNames(tx)) {
    const exercise = findDescriptorByName(previousExercisesByName, name);
    if (!exercise || findDescriptorByName(exercisesByName, name) || builtInExercises[exercise.id]) {
      continue;
    }
    const { id, descriptor } = exercise;
    if (!hasRecordVersion(tx, { type: 'exercises', id })) {
      upsert(tx, exercisesSchema, [{ id, payload: toExerciseDescriptorJSON(descriptor) }]);
    }
  }
}

function endWorkoutInProgress(tx: Database) {
  const workout = readActiveSession(tx);
  if (!workout) {
    return;
  }
  setActiveSession(tx, undefined);
  if (workout.isStarted) {
    writeSession(tx, workout.finishedAsOf(OffsetDateTime.now()));
  } else {
    deleteSession(tx, workout.id);
  }
}

function isMessageFrom(senderDeviceSyncId: string, type: DeviceSyncMessageContents['type']) {
  const { payload } = deviceSyncInboxQueueSchema;
  return and(
    eq(sql`json_extract(${payload}, '$.senderDeviceSyncId')`, senderDeviceSyncId),
    eq(sql`json_extract(${payload}, '$.contents.type')`, type),
  );
}

/** Reads one message at a time, because together the messages have all of the sender's data. */
function takeQueuedMessages(
  tx: Database,
  senderDeviceSyncId: string,
  type: DeviceSyncMessageContents['type'],
  handle: (contents: DeviceSyncMessageContents) => void,
) {
  const rows = tx
    .select({ seq: deviceSyncInboxQueueSchema.seq })
    .from(deviceSyncInboxQueueSchema)
    .where(isMessageFrom(senderDeviceSyncId, type))
    .orderBy(asc(deviceSyncInboxQueueSchema.seq))
    .all();
  for (const { seq } of rows) {
    const isRow = eq(deviceSyncInboxQueueSchema.seq, seq);
    const row = tx.select().from(deviceSyncInboxQueueSchema).where(isRow).get();
    if (row) {
      handle(DeviceSyncMessage.fromJSON(deviceSyncMessageMigrations.migrate(row.payload)).contents);
      tx.delete(deviceSyncInboxQueueSchema).where(isRow).run();
    }
  }
}
