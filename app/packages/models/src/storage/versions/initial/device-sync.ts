import { ProgramBlueprintJSON } from './blueprint';
import { ExerciseDescriptorJSON } from './exercise-descriptor';
import { FeedIdentityJSON, FriendJSON, ReceivedReactionJSON, SentReactionJSON } from './feed';
import { SessionJSON } from './session';
import { AesKeyJSON, InstantJSON, OffsetDateTimeJSON } from '../libs';

export interface ChangeStampJSON {
  changedAt: InstantJSON;
  changedBy: string;
}

export interface ChangedJSON<T> extends ChangeStampJSON {
  value: T;
}

/** A deleted record has a null `value`. */
export interface ChangedRecordJSON<T> extends ChangedJSON<T | null> {
  id: string;
}

export interface RecordVersionJSON extends ChangeStampJSON {
  id: string;
}

export interface DeviceSyncBuiltInFeedBackendJSON {
  type: 'built-in';
}

export interface DeviceSyncCustomFeedBackendJSON {
  type: 'custom';
  name: string;
  url: string;
  headers: { name: string; value: string }[];
}

export type DeviceSyncFeedBackendJSON = DeviceSyncBuiltInFeedBackendJSON | DeviceSyncCustomFeedBackendJSON;

export interface DeviceSyncFeedAccountJSON {
  identity: FeedIdentityJSON;
  backend: DeviceSyncFeedBackendJSON;
}

export interface DeviceSyncFeedPatchJSON {
  account?: ChangedJSON<DeviceSyncFeedAccountJSON | null>;
  friends: ChangedRecordJSON<FriendJSON>[];
  receivedReactions: ChangedRecordJSON<ReceivedReactionJSON>[];
  sentReactions: ChangedRecordJSON<SentReactionJSON>[];
}

/** The running timers of the workout in progress, which SessionJSON doesn't have. */
export interface WorkoutTimersJSON {
  sessionId: string;
  restTimer?: { startedAt: OffsetDateTimeJSON; pausedAt?: OffsetDateTimeJSON };
  cardioTimer?: { exerciseIndex: number; setIndex: number; startedAt: OffsetDateTimeJSON };
}

export interface DeviceSyncPatchJSON {
  type: 'patch';
  sessions: ChangedRecordJSON<SessionJSON>[];
  workoutTimers?: WorkoutTimersJSON;
  activeSessionId?: ChangedJSON<string | null>;
  exercises: ChangedRecordJSON<ExerciseDescriptorJSON>[];
  programs: ChangedRecordJSON<ProgramBlueprintJSON>[];
  activeProgramId?: ChangedJSON<string>;
  feed?: DeviceSyncFeedPatchJSON;
  isEndOfInitialSync: boolean;
  initialSyncProgress?: number;
}

export type DeviceSyncRecordTypeJSON =
  | 'sessions'
  | 'activeSessionId'
  | 'exercises'
  | 'programs'
  | 'activeProgramId'
  | 'feed.account'
  | 'feed.friends'
  | 'feed.receivedReactions'
  | 'feed.sentReactions';

export interface DeviceSyncDriftCheckJSON {
  type: 'driftCheck';
  hashes: Record<DeviceSyncRecordTypeJSON, string>;
}

export interface DeviceSyncRecordVersionsJSON {
  type: 'recordVersions';
  versions: Partial<Record<DeviceSyncRecordTypeJSON, RecordVersionJSON[]>>;
}

export interface DeviceSyncRotateKeyJSON {
  type: 'rotateKey';
  deviceName: string;
  newEncryptionKey: AesKeyJSON;
}

export interface DeviceSyncAddDeviceJSON {
  type: 'addDevice';
  deviceSyncId: string;
  deviceName: string;
  encryptionKey: AesKeyJSON;
}

export interface DeviceSyncRemoveDeviceJSON {
  type: 'removeDevice';
  deviceSyncId: string;
  newEncryptionKeys: Record<string, AesKeyJSON>;
}

export interface DeviceSyncPairingResultJSON {
  type: 'pairingResult';
  result: 'copied' | 'cancelled';
}

export type DeviceSyncMessageContentsJSON =
  | DeviceSyncPatchJSON
  | DeviceSyncDriftCheckJSON
  | DeviceSyncRecordVersionsJSON
  | DeviceSyncRotateKeyJSON
  | DeviceSyncAddDeviceJSON
  | DeviceSyncRemoveDeviceJSON
  | DeviceSyncPairingResultJSON;

export interface DeviceSyncMessageJSON {
  messageId: string;
  senderDeviceSyncId: string;
  sentAt: InstantJSON;
  contents: DeviceSyncMessageContentsJSON;
}

export interface PairInviteJSON {
  senderDeviceSyncId: string;
  senderDeviceName: string;
  senderEncryptionKey: AesKeyJSON;
}
