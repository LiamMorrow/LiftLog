import { DeviceSyncHubConnection, DeviceSyncHubTarget } from '@liftlog/sync/device-sync/hub-connection';
import { selectBackendForFeature } from '@/store/backends';
import { selectSyncsWithOtherDevices } from '@/store/device-sync';
import type { RootState } from '@/store/store';
import { selectActiveSessionId } from '@/store/stored-sessions';
import { AppState, Platform } from 'react-native';

/** Keeps the device sync hub connected while this device is pairing or has live sync on. */
export class DeviceSyncHubService {
  constructor(
    private readonly hubConnection: DeviceSyncHubConnection,
    private readonly getState: () => RootState,
  ) {
    AppState.addEventListener('change', () => this.sync());
  }

  /** Connects, reconnects or disconnects to match the current state. */
  sync() {
    this.hubConnection.setTarget(this.getTarget());
  }

  private getTarget(): DeviceSyncHubTarget | undefined {
    const state = this.getState();
    const backend = selectBackendForFeature(state, 'deviceSync');
    const { identity } = state.deviceSync;
    return backend && identity && this.needsConnection(state) ? { backend, identity } : undefined;
  }

  private needsConnection(state: RootState): boolean {
    if (state.deviceSync.pairingState.type !== 'not-pairing') {
      return true;
    }
    // The workout worker keeps the app running in the background on Android.
    const runsInBackground = Platform.OS === 'android' && selectActiveSessionId(state) !== undefined;
    const isAppRunning = AppState.currentState !== 'background' || runsInBackground;
    return state.settings.liveSyncEnabled && selectSyncsWithOtherDevices(state) && isAppRunning;
  }
}
