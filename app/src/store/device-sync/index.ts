import { DeviceSyncMessageResponse } from '@liftlog/models/device-sync-api-models';
import type { DeviceSyncHostState } from '@liftlog/sync/device-sync/host';
import { canRemoveDevices } from '@liftlog/sync/device-sync/remove-device';
import { selectBackendForFeature } from '@/store/backends';
import type { RootState } from '@/store/store';
import { PairingLink, toPairingUrl } from '@liftlog/sync/pairing-link';
import { createAction, createSelector, createSlice, PayloadAction } from '@reduxjs/toolkit';

export interface DeviceSyncState extends DeviceSyncHostState {
  isHydrated: boolean;
  /** The workout in progress across devices, if the user has left the workout on this device. */
  leftSessionId: string | undefined;
}

const initialState: DeviceSyncState = {
  isHydrated: false,
  pairingState: { type: 'not-pairing' },
  pairingError: undefined,
  pairingProgress: 0,
  identity: undefined,
  isRegistrationExpired: false,
  previousDecryptionKeys: [],
  receivers: {},
  removedDeviceSyncIds: [],
  leftSessionId: undefined,
};

const deviceSyncSlice = createSlice({
  name: 'deviceSync',
  initialState,
  reducers: {
    setIsHydrated(state, action: PayloadAction<boolean>) {
      state.isHydrated = action.payload;
    },
    patchDeviceSyncState(state, action: PayloadAction<Partial<DeviceSyncState>>) {
      Object.assign(state, action.payload);
    },
    setLeftSessionId(state, action: PayloadAction<string | undefined>) {
      state.leftSessionId = action.payload;
    },
    resetDeviceSync(state) {
      return { ...initialState, isHydrated: state.isHydrated };
    },
  },
});

export const initializeDeviceSyncSlice = createAction('initializeDeviceSyncSlice');

/** Registers this device and starts listening for a pair invite. Pairing replaces the data on this device. */
export const showPairingCode = createAction<{ deviceName: string; keepsWorkouts: boolean }>('showPairingCode');
/** Only dispatch this once the user has confirmed sending their data to the other device. */
export const sendPairInvite = createAction<{ link: PairingLink; deviceName: string }>('sendPairInvite');
/** The user has said that the other device shows this device as connected. */
export const confirmPairingConnection = createAction('confirmPairingConnection');
export const cancelPairing = createAction('cancelPairing');

/** Removes another device from every device, and replaces the keys that it knows. */
export const removeDevice = createAction<{ deviceSyncId: string }>('removeDevice');
export const stopSyncingThisDevice = createAction('stopSyncingThisDevice');

/** Closes the workout in progress on this device. The workout continues on the other devices. */
export const leaveWorkout = createAction('leaveWorkout');
export const rejoinWorkout = createAction('rejoinWorkout');
/** Finishes the workout in progress across devices, if nothing has been recorded for a while. */
export const autoFinishSyncedWorkout = createAction('autoFinishSyncedWorkout');

export const fetchDeviceSyncInbox = createAction('fetchDeviceSyncInbox');
export const deviceSyncMessageReceived = createAction<DeviceSyncMessageResponse>('deviceSyncMessageReceived');
export const flushDeviceSyncOutbox = createAction('flushDeviceSyncOutbox');
/** Waits until the changes stop before sending them, because recording a set changes a session several times. */
export const sendDeviceSyncChanges = createAction('sendDeviceSyncChanges');
/** The server says that this receiver is not registered. */
export const deviceSyncReceiverGone = createAction<{ deviceSyncId: string }>('deviceSyncReceiverGone');

/** Pairing replaced the feed account that this device had. The server still has the old account. */
export const deleteReplacedFeedAccount = createAction('deleteReplacedFeedAccount');

export const { setIsHydrated, patchDeviceSyncState, setLeftSessionId, resetDeviceSync } = deviceSyncSlice.actions;

export const deviceSyncReducer = deviceSyncSlice.reducer;

export const selectPairingUrl = createSelector(
  (state: RootState) => state.deviceSync.identity,
  (state: RootState) => state.deviceSync.pairingState,
  (state: RootState) => selectBackendForFeature(state, 'deviceSync'),
  (identity, pairingState, backend) =>
    identity && backend && pairingState.type === 'listening'
      ? toPairingUrl({
          deviceSyncId: identity.deviceSyncId,
          publicKey: pairingState.rsaKeyPair.publicKey,
          backendUrl: backend.isBuiltIn ? undefined : backend.url,
          syncsFeed: true,
        })
      : undefined,
);

/** Applying a change from another device updates every one of these slices. */
export function selectCanReceiveDeviceSyncChanges(state: RootState): boolean {
  const { deviceSync, backends, program, storedSessions, feed } = state;
  return !!deviceSync.identity && [deviceSync, backends, program, storedSessions, feed].every((x) => x.isHydrated);
}

export function selectCanRemoveDevices(state: RootState): boolean {
  return canRemoveDevices(state.deviceSync.pairingState);
}

export function selectSyncsWithOtherDevices(state: RootState): boolean {
  return Object.keys(state.deviceSync.receivers).length > 0;
}

export function selectIsWorkoutShared(state: RootState): boolean {
  return state.settings.liveSyncEnabled && selectSyncsWithOtherDevices(state);
}

export function selectSessionIdToRejoin(state: RootState): string | undefined {
  return selectIsWorkoutShared(state) ? state.deviceSync.leftSessionId : undefined;
}

export function selectUsesPairingLinkBackend(state: RootState, link: PairingLink): boolean {
  const backend = selectBackendForFeature(state, 'deviceSync');
  return link.backendUrl === undefined ? !!backend?.isBuiltIn : backend?.url === link.backendUrl;
}
