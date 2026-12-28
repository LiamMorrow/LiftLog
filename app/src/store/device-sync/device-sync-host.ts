import { showSnackbar } from '@/store/app';
import {
  deviceSyncReceiverGone,
  fetchDeviceSyncInbox,
  flushDeviceSyncOutbox,
  patchDeviceSyncState,
  resetDeviceSync,
  selectCanReceiveDeviceSyncChanges,
} from '@/store/device-sync';
import type { DeviceSyncContext } from '@/store/device-sync/pairing-effects';
import { reloadStore } from '@/store/device-sync/reload-store';
import { showPatch } from '@/store/device-sync/show-patch';
import { clearFeedState } from '@/store/feed';
import { selectActiveSession } from '@/store/stored-sessions';
import type { DeviceSyncHost, StopResult } from '@liftlog/sync/device-sync/host';

/** Runs the device sync protocol on the Redux store. */
export function createDeviceSyncHost(context: DeviceSyncContext): DeviceSyncHost {
  const { dispatch, getState, extra } = context;
  return {
    db: extra.db,
    apiService: extra.deviceSyncApiService,
    encryptionService: extra.deviceSyncEncryptionService,
    logger: extra.logger,
    state: {
      get: () => getState().deviceSync,
      update: (changes) => dispatch(patchDeviceSyncState(changes)),
    },
    device: {
      canReceiveChanges: () => selectCanReceiveDeviceSyncChanges(getState()),
      isLiveSyncOn: () => getState().settings.liveSyncEnabled,
      getOpenWorkout: () => selectActiveSession(getState()),
      getBuiltInExercises: () => getState().storedSessions.builtInExercises,
    },
    tasks: {
      flushOutbox: () => dispatch(flushDeviceSyncOutbox()),
      fetchInbox: () => dispatch(fetchDeviceSyncInbox()),
      forgetReceiver: (deviceSyncId) => dispatch(deviceSyncReceiverGone({ deviceSyncId })),
    },
    events: {
      onPatchApplied: (patch) => showPatch(context, patch),
      onInitialSyncReceived: () => reloadStore(context),
      onStopped: (result) => showStopped(context, result),
    },
  };
}

function showStopped({ dispatch, extra: { tolgee } }: DeviceSyncContext, { error, hasForgottenFeed }: StopResult) {
  dispatch(resetDeviceSync());
  if (hasForgottenFeed) {
    dispatch(clearFeedState());
  }
  dispatch(patchDeviceSyncState({ pairingError: error }));
  if (error === 'registration-expired') {
    dispatch(showSnackbar({ text: tolgee.t('device_sync.registration_expired.message'), duration: 10_000 }));
  }
}
