import { DeviceSyncMessageResponse } from '@liftlog/models/device-sync-api-models';
import { Base64Response } from '@/services/backend-api-service';
import { HubConnectionFactory } from '@/services/hub-connection-factory';
import { selectBackendForFeature } from '@/store/backends';
import { selectSyncsWithOtherDevices } from '@/store/device-sync';
import type { RootState } from '@/store/store';
import { selectActiveSessionId } from '@/store/stored-sessions';
import { base64ToUint8Array } from '@liftlog/models/utils/base64';
import { HubConnection } from '@microsoft/signalr';
import { AppState, Platform } from 'react-native';

export interface DeviceSyncHubListener {
  connected(): void;
  messageReceived(message: DeviceSyncMessageResponse): void;
}

const MAX_CONNECT_DELAY_MS = 30_000;

function connectDelayMs(failedAttempts: number) {
  return Math.min(MAX_CONNECT_DELAY_MS, 1000 * 2 ** failedAttempts);
}

/** The connection to the device sync hub, which is open while this device is pairing or has live sync on. */
export class DeviceSyncHubService {
  private connection: HubConnection | undefined;
  private connectionKey: string | undefined;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;
  private listener: DeviceSyncHubListener | undefined;

  constructor(
    private readonly hubConnectionFactory: HubConnectionFactory,
    private readonly getState: () => RootState,
  ) {
    AppState.addEventListener('change', () => this.sync());
  }

  setListener(listener: DeviceSyncHubListener) {
    this.listener = listener;
  }

  /** Connects, reconnects or disconnects to match the current state. */
  sync() {
    const target = this.target();
    if (target?.key === this.connectionKey) {
      return;
    }
    this.stop();
    if (target) {
      this.start(target);
    }
  }

  private target() {
    const state = this.getState();
    const backend = selectBackendForFeature(state, 'deviceSync');
    const { identity } = state.deviceSync;
    if (!backend || !identity || !this.needsConnection(state)) {
      return undefined;
    }
    return { backend, identity, key: JSON.stringify([backend.url, backend.headers, identity.deviceSyncId]) };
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

  private start({ backend, identity, key }: NonNullable<ReturnType<DeviceSyncHubService['target']>>) {
    const connection = this.hubConnectionFactory.create(backend, '/device-sync-hub', {
      reconnectPolicy: { nextRetryDelayInMilliseconds: ({ previousRetryCount }) => connectDelayMs(previousRetryCount) },
    });
    const isCurrent = () => this.connection === connection;

    const authenticate = async () => {
      try {
        await connection.invoke('Authenticate', identity.deviceSyncId, identity.secret);
      } catch (error) {
        console.warn('The device sync hub did not accept this device', error);
        return;
      }
      if (isCurrent()) {
        this.listener?.connected();
      }
    };
    const connect = async (failedAttempts: number) => {
      try {
        await connection.start();
      } catch (error) {
        console.warn('Could not connect to the device sync hub', error);
        scheduleConnect(failedAttempts + 1);
        return;
      }
      await authenticate();
    };
    const scheduleConnect = (failedAttempts: number) => {
      if (isCurrent()) {
        this.connectTimer = setTimeout(() => void connect(failedAttempts), connectDelayMs(failedAttempts));
      }
    };

    connection.on('ReceiveMessage', ({ id, encryptedMessage }: Base64Response<DeviceSyncMessageResponse>) =>
      this.listener?.messageReceived({ id, encryptedMessage: base64ToUint8Array(encryptedMessage) }),
    );
    connection.onreconnected(() => void authenticate());
    connection.onclose(() => scheduleConnect(0));

    this.connection = connection;
    this.connectionKey = key;
    void connect(0);
  }

  private stop() {
    clearTimeout(this.connectTimer);
    const connection = this.connection;
    this.connection = undefined;
    this.connectionKey = undefined;
    void connection?.stop();
  }
}
