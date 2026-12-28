import type { ExerciseDescriptor } from '@liftlog/models/exercise-models';
import type {
  DeviceSyncIdentity,
  DeviceSyncReceiver,
  InitialSyncPairingState,
} from '@liftlog/models/device-sync-models';
import type { AesKey, RsaKeyPair } from '@liftlog/models/encryption-models';
import type { Session } from '@liftlog/models/session-models';
import type { DeviceSyncApiService } from '../api/device-sync-api-service';
import type { Database } from '@liftlog/database/database';
import type { DeviceSyncEncryptionService } from '../device-sync-encryption-service';
import type { AppliedPatch } from './apply-patch';

export type PairingState =
  | { type: 'not-pairing' }
  /** This device shows a pairing code, and accepts a pair invite from another device. */
  | { type: 'listening'; rsaKeyPair: RsaKeyPair; keepsWorkouts: boolean }
  | InitialSyncPairingState;

export interface DeviceSyncHostState {
  identity: DeviceSyncIdentity | undefined;
  /** The server deletes a device that has not connected for 90 days. */
  isRegistrationExpired: boolean;
  pairingState: PairingState;
  pairingError: PairingError | undefined;
  /** How much of the initial sync this device has sent or received, from 0 to 1. */
  pairingProgress: number;
  /** Messages that were sent before this device got a new key still use the old key. */
  previousDecryptionKeys: AesKey[];
  receivers: Record<string, DeviceSyncReceiver>;
  removedDeviceSyncIds: string[];
}

export type PairingError =
  | 'server-unavailable'
  | 'different-backend'
  | 'link-expired'
  | 'cancelled-by-other-device'
  | 'update-required'
  | 'copy-failed'
  | 'removed-by-other-device'
  | 'registration-expired';

export interface StopResult {
  error: PairingError | undefined;
  /** The database has no feed data either, because the other devices still use the feed account. */
  hasForgottenFeed: boolean;
}

/** What the device sync protocol needs from the program that it runs in. */
export interface DeviceSyncHost {
  db: Database;
  apiService: Pick<DeviceSyncApiService, keyof DeviceSyncApiService>;
  encryptionService: DeviceSyncEncryptionService;
  logger: Record<'warn' | 'error', (message: string, details: unknown) => void>;
  state: DeviceSyncStateStore;
  device: DeviceSyncDeviceInfo;
  tasks: DeviceSyncTasks;
  events: DeviceSyncEvents;
}

/** The state in memory. The protocol saves the state that has to survive a restart in the database itself. */
export interface DeviceSyncStateStore {
  /** The state can change while the protocol waits for the server. */
  get(): DeviceSyncHostState;
  /** Keeps the objects that are not in `changes`, because the protocol compares them by reference. */
  update(changes: Partial<DeviceSyncHostState>): void;
}

export interface DeviceSyncDeviceInfo {
  /** Received messages wait in the database while this function returns false. */
  canReceiveChanges(): boolean;
  isLiveSyncOn(): boolean;
  /** The workout that is open on this device, which can be newer than the workout in the database. */
  getOpenWorkout(): Session | undefined;
  getBuiltInExercises(): Record<string, ExerciseDescriptor>;
}

/** Starts the protocol function with the same name, without waiting for the function to finish. */
export interface DeviceSyncTasks {
  flushOutbox(): void;
  fetchInbox(): void;
  forgetReceiver(deviceSyncId: string): void;
}

/** The database already has the result of each event. */
export interface DeviceSyncEvents {
  onPatchApplied(patch: AppliedPatch): void;
  /** The initial sync has replaced the data on this device, including the receivers and the pairing state. */
  onInitialSyncReceived(): void;
  /** The host has to reset its state. */
  onStopped(result: StopResult): void;
}
