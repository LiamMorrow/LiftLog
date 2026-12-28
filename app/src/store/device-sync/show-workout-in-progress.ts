import { readSession } from '@liftlog/database/sessions';
import { readSyncedWorkoutId } from '@liftlog/sync/db/synced-workout';
import { ChangedRecord } from '@liftlog/models/device-sync-models';
import { Session } from '@liftlog/models/session-models';
import { setLeftSessionId } from '@/store/device-sync';
import type { DeviceSyncContext } from '@/store/device-sync/pairing-effects';
import { closeSession, openSession, selectActiveSessionId, setActiveSessionId } from '@/store/stored-sessions';

/**
 * Shows the workout in progress across devices, unless the user has left the workout on this device. Closes the
 * workout on this device if it has ended on another device. `previousSyncedWorkoutId` is the workout in progress
 * across devices before the last change. `receivedSessions` have running timers, which the database doesn't store.
 */
export function showWorkoutInProgress(
  { dispatch, getState, extra: { db } }: DeviceSyncContext,
  {
    previousSyncedWorkoutId,
    receivedSessions = [],
  }: { previousSyncedWorkoutId?: string | undefined; receivedSessions?: ChangedRecord<Session>[] } = {},
) {
  const shownWorkoutId = selectActiveSessionId(getState());
  const syncedWorkoutId = readSyncedWorkoutId(db);
  const { leftSessionId } = getState().deviceSync;
  const hasLeftWorkout = leftSessionId !== undefined && leftSessionId === syncedWorkoutId;
  if (leftSessionId && !hasLeftWorkout) {
    dispatch(setLeftSessionId(undefined));
  }
  if (shownWorkoutId === syncedWorkoutId) {
    return;
  }

  const canShowSyncedWorkout = getState().settings.liveSyncEnabled && !hasLeftWorkout;
  const received = receivedSessions.find((x) => x.id === syncedWorkoutId)?.value;
  const readSyncedWorkout = () =>
    received && received !== 'deleted' ? received : syncedWorkoutId && readSession(db, syncedWorkoutId);
  const syncedWorkout = canShowSyncedWorkout ? readSyncedWorkout() : undefined;
  if (syncedWorkout) {
    dispatch(openSession(syncedWorkout));
    dispatch(setActiveSessionId(syncedWorkout.id));
  } else if (shownWorkoutId && shownWorkoutId === previousSyncedWorkoutId) {
    dispatch(setActiveSessionId(undefined));
  } else {
    return;
  }
  if (shownWorkoutId) {
    dispatch(closeSession(shownWorkoutId));
  }
}
