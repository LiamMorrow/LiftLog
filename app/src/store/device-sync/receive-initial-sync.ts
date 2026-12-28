import {
  enqueueDeviceSyncMessage,
  readFeedAccountToDelete,
  writeDeviceSyncReceiver,
  writeFeedAccountToDelete,
  readDeviceSync,
  writePairingState,
} from '@/db/device-sync';
import {
  deleteSyncedDataExceptSessions,
  hasRecordVersion,
  queueKeptRecords,
  readFeedAccount,
  readKeptExerciseNames,
  withoutOldChanges,
  writePatch,
} from '@/db/device-sync-records';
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
import { backendHeaderRecord } from '@liftlog/models/backend';
import {
  DeviceSyncFeedBackend,
  DeviceSyncMessage,
  DeviceSyncMessageContents,
  DeviceSyncPairingResult,
} from '@liftlog/models/device-sync-models';
import {
  ExerciseDescriptor,
  fromExerciseDescriptorJSON,
  toExerciseDescriptorJSON,
} from '@liftlog/models/exercise-models';
import { deviceSyncMessageMigrations, exerciseDescriptorMigrations } from '@liftlog/models/storage/versions/migrations';
import { UnsupportedVersionError } from '@liftlog/models/storage/versions/migrations/migrator';
import { ApiErrorType } from '@/services/api-error';
import { RequestTarget } from '@/services/backend-api-service';
import { builtInBackend, initializeBackendsStateSlice } from '@/store/backends';
import { deleteReplacedFeedAccount, patchDeviceSyncState, setPairingError } from '@/store/device-sync';
import { showPrograms } from '@/store/device-sync/apply-patch';
import type { DeviceSyncContext } from '@/store/device-sync/pairing-effects';
import { showWorkoutInProgress } from '@/store/device-sync/show-workout-in-progress';
import { createRetry, createTaskQueue } from '@/store/device-sync/task-queue';
import { fetchUpcomingSessions } from '@/store/program';
import type { AddEffectFn } from '@/store/store';
import { closeSession, setActiveSessionId, setExercises } from '@/store/stored-sessions';
import { findDescriptorByName, indexDescriptorsByName } from '@/utils/muscle-volume';
import { Instant, OffsetDateTime } from '@js-joda/core';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

type ExerciseRecord = Record<string, ExerciseDescriptor>;

export function addReceiveInitialSyncEffects(addEffect: AddEffectFn) {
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

export function isEndOfInitialSyncQueued({ getState, extra: { db } }: DeviceSyncContext): boolean {
  const { pairingState } = getState().deviceSync;
  if (pairingState.type !== 'receiving-initial-sync') {
    return false;
  }
  const isEndPatch = eq(sql`json_extract(${deviceSyncInboxQueueSchema.payload}, '$.contents.isEndOfInitialSync')`, 1);
  const endPatch = db
    .select({ seq: deviceSyncInboxQueueSchema.seq })
    .from(deviceSyncInboxQueueSchema)
    .where(and(isMessageFrom(pairingState.senderDeviceSyncId, 'patch'), isEndPatch))
    .get();
  return endPatch !== undefined;
}

export function readInitialSyncProgress(db: ExpoSQLiteDatabase, senderDeviceSyncId: string): number {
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
export function receiveInitialSync(context: DeviceSyncContext) {
  const {
    dispatch,
    getState,
    extra: { db, logger },
  } = context;
  const { identity, pairingState, removedDeviceSyncIds } = getState().deviceSync;
  if (
    !identity ||
    pairingState.type !== 'receiving-initial-sync' ||
    !pairingState.isConnectionConfirmed ||
    !isEndOfInitialSyncQueued(context)
  ) {
    return;
  }
  try {
    const devicesToIgnore = [identity.deviceSyncId, ...removedDeviceSyncIds];
    const { builtInExercises } = getState().storedSessions;
    replaceData(db, identity.deviceSyncId, pairingState, { devicesToIgnore, builtInExercises });
  } catch (error) {
    logger.error('Could not save the initial sync', error);
    dispatch(setPairingError(error instanceof UnsupportedVersionError ? 'update-required' : 'copy-failed'));
    return;
  }
  reloadStore(context);
}

function replaceData(
  db: ExpoSQLiteDatabase,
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
        const { deviceSyncId, deviceName, encryptionKey } = contents;
        writeDeviceSyncReceiver(tx, {
          deviceSyncId,
          name: deviceName,
          aesKey: encryptionKey,
          lastHeardFromAt: Instant.now(),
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
function keepUsedExercises(
  tx: ExpoSQLiteDatabase,
  previousExercises: ExerciseRecord,
  builtInExercises: ExerciseRecord,
) {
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

function readExercises(db: ExpoSQLiteDatabase): ExerciseRecord {
  const rows = db.select().from(exercisesSchema).all();
  return Object.fromEntries(
    rows.map((x) => [x.id, fromExerciseDescriptorJSON(exerciseDescriptorMigrations.migrate(x.payload))]),
  );
}

function endWorkoutInProgress(tx: ExpoSQLiteDatabase) {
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
  tx: ExpoSQLiteDatabase,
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

function reloadStore(context: DeviceSyncContext) {
  const {
    dispatch,
    getState,
    extra: { db },
  } = context;
  dispatch(setActiveSessionId(undefined));
  Object.keys(getState().storedSessions.openSessions).forEach((id) => dispatch(closeSession(id)));

  dispatch(setExercises(readExercises(db)));

  showPrograms(context);
  dispatch(patchDeviceSyncState({ ...readDeviceSync(db), pairingError: undefined }));
  showWorkoutInProgress(context);
  dispatch(fetchUpcomingSessions());
  dispatch(initializeBackendsStateSlice());
}
