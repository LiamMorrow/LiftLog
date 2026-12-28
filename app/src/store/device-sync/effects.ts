import { readDeviceSync } from '@/db/device-sync';
import {
  clearBackendAssignment,
  putBackend,
  removeBackend,
  setBackendAssignment,
  setBackendAssignments,
  setBackends,
} from '@/store/backends';
import {
  deleteReplacedFeedAccount,
  initializeDeviceSyncSlice,
  patchDeviceSyncState,
  putReceiver,
  removeReceiver,
  resetDeviceSync,
  setIsHydrated,
  setPairingState,
} from '@/store/device-sync';
import { addInboxEffects } from '@/store/device-sync/inbox-effects';
import { addOutboxEffects } from '@/store/device-sync/outbox-effects';
import { addPairingEffects } from '@/store/device-sync/pairing-effects';
import { addReceiveInitialSyncEffects } from '@/store/device-sync/receive-initial-sync';
import { addRemoveDeviceEffects } from '@/store/device-sync/remove-device-effects';
import { addWorkoutInProgressEffects } from '@/store/device-sync/workout-in-progress';
import { setLiveSyncEnabled } from '@/store/settings';
import type { AddEffectFn } from '@/store/store';
import { deleteStoredSession, setActiveSessionId } from '@/store/stored-sessions';

export function applyDeviceSyncEffects(addEffect: AddEffectFn) {
  addEffect(initializeDeviceSyncSlice, (_, { cancelActiveListeners, dispatch, extra: { db } }) => {
    cancelActiveListeners();
    dispatch(patchDeviceSyncState(readDeviceSync(db) ?? {}));
    dispatch(setIsHydrated(true));
    dispatch(deleteReplacedFeedAccount());
  });

  addEffect(
    [
      patchDeviceSyncState,
      setPairingState,
      resetDeviceSync,
      putReceiver,
      removeReceiver,
      setLiveSyncEnabled,
      setActiveSessionId,
      deleteStoredSession,
      setBackends,
      setBackendAssignments,
      setBackendAssignment,
      clearBackendAssignment,
      putBackend,
      removeBackend,
    ],
    (_, { extra: { deviceSyncHubService } }) => deviceSyncHubService.sync(),
  );

  addPairingEffects(addEffect);
  addReceiveInitialSyncEffects(addEffect);
  addRemoveDeviceEffects(addEffect);
  addWorkoutInProgressEffects(addEffect);
  addInboxEffects(addEffect);
  addOutboxEffects(addEffect);
}
