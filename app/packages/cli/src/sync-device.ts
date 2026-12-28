import type { DeviceSyncMessageResponse } from '@liftlog/models/device-sync-api-models';
import type { DeviceSyncPatch } from '@liftlog/models/device-sync-models';
import { DeviceSyncApiService } from '@liftlog/sync/api/device-sync-api-service';
import type { Database } from '@liftlog/database/database';
import { readDeviceSync } from '@liftlog/sync/db/device-sync';
import { DeviceSyncEncryptionService } from '@liftlog/sync/device-sync-encryption-service';
import { sendDriftChecks } from '@liftlog/sync/device-sync/drift-check';
import { fetchInbox, FetchInboxResult, receiveHubMessage } from '@liftlog/sync/device-sync/fetch-inbox';
import { flushOutbox } from '@liftlog/sync/device-sync/flush-outbox';
import type { DeviceSyncHost, DeviceSyncHostState } from '@liftlog/sync/device-sync/host';
import { forgetReceiver } from '@liftlog/sync/device-sync/stop-syncing';
import { createRetry, createTaskQueue } from '@liftlog/sync/device-sync/task-queue';
import { EncryptionService } from '@liftlog/sync/encryption-service';
import { EventEmitter, once } from 'node:events';
import { debuglog } from 'node:util';
import { DeviceSyncBackend, readDeviceSyncBackend } from './backend';

const debugLog = debuglog('liftlog');

const InitialState: DeviceSyncHostState = {
  identity: undefined,
  isRegistrationExpired: false,
  pairingState: { type: 'not-pairing' },
  pairingError: undefined,
  pairingProgress: 0,
  previousDecryptionKeys: [],
  receivers: {},
  removedDeviceSyncIds: [],
};

/** Runs the device sync protocol for the CLI, which never has a workout in progress. */
export class SyncDevice {
  readonly backend: DeviceSyncBackend;
  readonly host: DeviceSyncHost;
  receivedChangeCount = 0;
  hasUnsentChanges = false;

  private state: DeviceSyncHostState;
  private readonly stateChanges = new EventEmitter();
  private readonly enqueueInboxTask = createTaskQueue();
  private readonly enqueueOutboxTask = createTaskQueue();
  private readonly inboxRetry = createRetry();
  private readonly outboxRetry = createRetry();
  private readonly runningTasks = new Set<Promise<void>>();
  private taskErrors: unknown[] = [];

  /** With `retriesTasks`, a task that could not reach the server runs again later. */
  constructor(
    private readonly db: Database,
    private readonly options: { retriesTasks: boolean },
  ) {
    this.state = { ...InitialState, ...readDeviceSync(db) };
    this.backend = readDeviceSyncBackend(db);
    this.host = this.createHost();
  }

  get otherDeviceNames(): string {
    return Object.values(this.state.receivers)
      .map((x) => x.name)
      .join(', ');
  }

  onStateChange(listener: () => void) {
    this.stateChanges.on('change', listener);
  }

  async waitForState(isExpected: (state: DeviceSyncHostState) => boolean, signal: AbortSignal) {
    while (!isExpected(this.state)) {
      await once(this.stateChanges, 'change', { signal });
    }
    return this.state;
  }

  /** Fetches and sends every change, and checks for drift. */
  async sync(): Promise<FetchInboxResult> {
    const result = await this.enqueueInboxTask(() => fetchInbox(this.host));
    if (result === 'fetched') {
      await sendDriftChecks(this.host);
    }
    await this.finishTasks();
    return result;
  }

  async sendChanges() {
    this.host.tasks.flushOutbox();
    await this.finishTasks();
  }

  receiveMessage(message: DeviceSyncMessageResponse) {
    this.startTask(
      this.enqueueInboxTask(async () => {
        if (await receiveHubMessage(this.host, message)) {
          this.host.tasks.fetchInbox();
        }
      }),
    );
  }

  /** Waits for the running tasks, and the tasks that they start. */
  async finishTasks() {
    while (this.runningTasks.size) {
      await Promise.all(this.runningTasks);
    }
    const [error] = this.taskErrors;
    this.taskErrors = [];
    if (error) {
      throw error;
    }
  }

  stopRetrying() {
    this.inboxRetry.reset();
    this.outboxRetry.reset();
  }

  private createHost(): DeviceSyncHost {
    return {
      db: this.db,
      apiService: new DeviceSyncApiService({ fetch, getTarget: () => this.backend }),
      encryptionService: new DeviceSyncEncryptionService(new EncryptionService()),
      logger: { warn: debugLog, error: debugLog },
      state: {
        get: () => this.state,
        update: (changes) => this.setState({ ...this.state, ...changes }),
      },
      device: {
        canReceiveChanges: () => this.state.identity !== undefined,
        isLiveSyncOn: () => false,
        getOpenWorkout: () => undefined,
        getBuiltInExercises: () => ({}),
      },
      tasks: {
        flushOutbox: () => this.startTask(this.enqueueOutboxTask(() => this.flushOutbox())),
        fetchInbox: () => this.startTask(this.enqueueInboxTask(() => this.fetchInbox())),
        forgetReceiver: (deviceSyncId) => this.startTask(forgetReceiver(this.host, deviceSyncId)),
      },
      events: {
        onPatchApplied: ({ changes }) => (this.receivedChangeCount += countChanges(changes)),
        onInitialSyncReceived: () =>
          this.setState({ ...this.state, ...readDeviceSync(this.db), pairingError: undefined }),
        onStopped: ({ error }) => this.setState({ ...InitialState, pairingError: error }),
      },
    };
  }

  private setState(state: DeviceSyncHostState) {
    this.state = state;
    this.stateChanges.emit('change');
  }

  private startTask(task: Promise<void>) {
    const runningTask = task
      .catch((error: unknown) => void this.taskErrors.push(error))
      .finally(() => this.runningTasks.delete(runningTask));
    this.runningTasks.add(runningTask);
  }

  private async fetchInbox() {
    const result = await fetchInbox(this.host);
    this.inboxRetry.reset();
    if (result === 'try-again' && this.options.retriesTasks) {
      this.inboxRetry.schedule(() => this.host.tasks.fetchInbox());
    }
  }

  private async flushOutbox() {
    this.hasUnsentChanges = !(await flushOutbox(this.host));
    if (!this.hasUnsentChanges) {
      this.outboxRetry.reset();
    } else if (this.options.retriesTasks) {
      this.outboxRetry.schedule(() => this.host.tasks.flushOutbox());
    }
  }
}

function countChanges({ sessions, exercises, programs, activeProgramId }: DeviceSyncPatch) {
  return sessions.length + exercises.length + programs.length + (activeProgramId ? 1 : 0);
}
