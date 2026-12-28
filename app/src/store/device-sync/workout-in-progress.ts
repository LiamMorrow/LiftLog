import { activeSessionRecord, isChangedByAnotherDevice, toRecordIds } from '@liftlog/sync/db/device-sync-records';
import { readSession } from '@liftlog/database/sessions';
import { readSyncedWorkoutId, writeLeftSessionId, writeSyncedWorkoutId } from '@liftlog/sync/db/synced-workout';
import {
  autoFinishSyncedWorkout,
  leaveWorkout,
  patchDeviceSyncState,
  rejoinWorkout,
  sendDeviceSyncChanges,
  setLeftSessionId,
} from '@/store/device-sync';
import { commitSyncedChange } from '@/store/device-sync/commit-synced-change';
import { fetchChanges } from '@/store/device-sync/inbox-effects';
import type { DeviceSyncContext } from '@/store/device-sync/pairing-effects';
import { showWorkoutInProgress } from '@/store/device-sync/show-workout-in-progress';
import { setLiveSyncEnabled } from '@/store/settings';
import type { AddEffectFn } from '@/store/store';
import {
  closeSession,
  openSession,
  selectActiveSessionId,
  sessionFinished,
  setActiveSessionId,
} from '@/store/stored-sessions';
import { OffsetDateTime } from '@js-joda/core';
import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

export function addWorkoutInProgressEffects(addEffect: AddEffectFn) {
  addEffect([setActiveSessionId, patchDeviceSyncState], (_, context) => shareWorkoutInProgress(context));

  addEffect(setLiveSyncEnabled, ({ payload: isLiveSyncOn }, context) => {
    if (!isLiveSyncOn || !context.getState().settings.isHydrated) {
      return;
    }
    shareWorkoutInProgress(context);
    showWorkoutInProgress(context);
    context.dispatch(sendDeviceSyncChanges());
  });

  addEffect(leaveWorkout, (_, { dispatch, getState, extra: { db } }) => {
    const sessionId = selectActiveSessionId(getState());
    if (!sessionId || sessionId !== readSyncedWorkoutId(db)) {
      return;
    }
    writeLeftSessionId(db, sessionId);
    dispatch(setLeftSessionId(sessionId));
    dispatch(setActiveSessionId(undefined));
    dispatch(closeSession(sessionId));
  });

  addEffect(rejoinWorkout, (_, context) => {
    writeLeftSessionId(context.extra.db, undefined);
    context.dispatch(setLeftSessionId(undefined));
    showWorkoutInProgress(context);
  });

  addEffect(autoFinishSyncedWorkout, async (_, context) => {
    const {
      dispatch,
      getState,
      extra: { db },
    } = context;
    if (!readDueWorkout(db) || (await fetchChanges(context)) !== 'fetched') {
      return;
    }
    const workout = readDueWorkout(db);
    if (!workout || isChangedByAnotherDevice(db, { type: 'sessions', id: workout.id })) {
      return;
    }
    if (selectActiveSessionId(getState()) !== workout.id) {
      dispatch(openSession(workout.finishedAsOf(OffsetDateTime.now())));
    }
    dispatch(sessionFinished(workout.id));
    dispatch(setLeftSessionId(undefined));
  });
}

function readDueWorkout(db: ExpoSQLiteDatabase) {
  const syncedWorkoutId = readSyncedWorkoutId(db);
  const workout = syncedWorkoutId ? readSession(db, syncedWorkoutId) : undefined;
  return workout?.isDueToAutoFinishAt(OffsetDateTime.now()) ? workout : undefined;
}

/** Makes the workout in progress on this device the workout in progress across devices. */
function shareWorkoutInProgress({ dispatch, getState, extra: { db } }: DeviceSyncContext) {
  const { deviceSync, settings } = getState();
  const sessionId = selectActiveSessionId(getState());
  if (!sessionId || !settings.liveSyncEnabled || !deviceSync.identity || readSyncedWorkoutId(db) === sessionId) {
    return;
  }
  commitSyncedChange(db, dispatch, (tx) => {
    writeSyncedWorkoutId(tx, sessionId);
    return [activeSessionRecord, ...toRecordIds('sessions', [sessionId])];
  });
  dispatch(setLeftSessionId(undefined));
}
