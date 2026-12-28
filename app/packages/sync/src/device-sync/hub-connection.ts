import type { DeviceSyncMessageResponse } from '@liftlog/models/device-sync-api-models';
import type { DeviceSyncIdentity } from '@liftlog/models/device-sync-models';
import { base64ToUint8Array } from '@liftlog/models/utils/base64';
import type { HubConnection } from '@microsoft/signalr';
import type { Base64Response, RequestTarget } from '../api/api-client';
import type { HubConnectionFactory } from '../api/hub-connection-factory';

export interface DeviceSyncHubListener {
  connected(): void;
  messageReceived(message: DeviceSyncMessageResponse): void;
}

export interface DeviceSyncHubTarget {
  backend: RequestTarget;
  identity: DeviceSyncIdentity;
}

const MAX_CONNECT_DELAY_MS = 30_000;

function connectDelayMs(failedAttempts: number) {
  return Math.min(MAX_CONNECT_DELAY_MS, 1000 * 2 ** failedAttempts);
}

function getTargetKey({ backend, identity }: DeviceSyncHubTarget) {
  return JSON.stringify([backend.url, backend.headers, identity.deviceSyncId]);
}

/** The connection to the device sync hub, which reconnects until there is no target. */
export class DeviceSyncHubConnection {
  private connection: HubConnection | undefined;
  private connectionKey: string | undefined;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly hubConnectionFactory: HubConnectionFactory,
    private readonly listener: DeviceSyncHubListener,
  ) {}

  /** Connects, reconnects or disconnects to match the target. */
  setTarget(target: DeviceSyncHubTarget | undefined) {
    if ((target && getTargetKey(target)) === this.connectionKey) {
      return;
    }
    this.stop();
    if (target) {
      this.start(target);
    }
  }

  private start(target: DeviceSyncHubTarget) {
    const { backend, identity } = target;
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
        this.listener.connected();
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
      this.listener.messageReceived({ id, encryptedMessage: base64ToUint8Array(encryptedMessage) }),
    );
    connection.onreconnected(() => void authenticate());
    connection.onclose(() => scheduleConnect(0));

    this.connection = connection;
    this.connectionKey = getTargetKey(target);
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
