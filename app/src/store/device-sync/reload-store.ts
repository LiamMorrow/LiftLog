import { readDeviceSync } from '@liftlog/sync/db/device-sync';
import { readExercises } from '@liftlog/database/exercises';
import { initializeBackendsStateSlice } from '@/store/backends';
import { patchDeviceSyncState } from '@/store/device-sync';
import type { DeviceSyncContext } from '@/store/device-sync/pairing-effects';
import { showPrograms } from '@/store/device-sync/show-patch';
import { showWorkoutInProgress } from '@/store/device-sync/show-workout-in-progress';
import { fetchUpcomingSessions } from '@/store/program';
import { closeSession, setActiveSessionId, setExercises } from '@/store/stored-sessions';

/** Shows the data that the initial sync has saved in the database. */
export function reloadStore(context: DeviceSyncContext) {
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
