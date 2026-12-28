import { Backend } from './backend';
import { ProgramBlueprint } from './blueprint-models';
import { AesKey } from './encryption-models';
import { ExerciseDescriptor, fromExerciseDescriptorJSON, toExerciseDescriptorJSON } from './exercise-models';
import { FeedIdentity, Friend, ReceivedReaction, SentReaction } from './feed-models';
import { RecordedCardioExercise, RestTimer, Session } from './session-models';
import {
  ChangedJSON,
  ChangedRecordJSON,
  DeviceSyncAddDeviceJSON,
  DeviceSyncPairingResultJSON,
  DeviceSyncDriftCheckJSON,
  DeviceSyncFeedAccountJSON,
  DeviceSyncFeedPatchJSON,
  DeviceSyncMessageContentsJSON,
  DeviceSyncMessageJSON,
  DeviceSyncMessagePartJSON,
  DeviceSyncPatchJSON,
  DeviceSyncRecordTypeJSON,
  DeviceSyncRecordVersionsJSON,
  DeviceSyncRemoveDeviceJSON,
  DeviceSyncRotateKeyJSON,
  fromAesKeyJSON,
  fromBase64Uint8ArrayJSON,
  fromInstantJson,
  fromOffsetDateTimeJSON,
  PairInviteJSON,
  RecordVersionJSON,
  SessionJSON,
  toAesKeyJSON,
  toBase64Uint8ArrayJSON,
  toInstantJson,
  toOffsetDateTimeJSON,
  WorkoutTimersJSON,
} from './storage/versions/latest';
import { Instant, OffsetDateTime } from '@js-joda/core';
import { match } from 'ts-pattern';

export class Changed<T> {
  constructor(
    readonly value: T,
    readonly changedAt: Instant,
    readonly changedBy: string,
  ) {}

  static fromJSON<TJson, T>(json: ChangedJSON<TJson>, valueFromJSON: (value: TJson) => T): Changed<T> {
    return new Changed(valueFromJSON(json.value), fromInstantJson(json.changedAt), json.changedBy);
  }

  toJSON<TJson>(valueToJSON: (value: T) => TJson): ChangedJSON<TJson> {
    return {
      value: valueToJSON(this.value),
      changedAt: toInstantJson(this.changedAt),
      changedBy: this.changedBy,
    };
  }
}

export class ChangedRecord<T> {
  constructor(
    readonly id: string,
    readonly value: T | 'deleted',
    readonly changedAt: Instant,
    readonly changedBy: string,
  ) {}

  static fromJSON<TJson, T>(json: ChangedRecordJSON<TJson>, valueFromJSON: (value: TJson) => T): ChangedRecord<T> {
    return new ChangedRecord<T>(
      json.id,
      json.value === null ? 'deleted' : valueFromJSON(json.value),
      fromInstantJson(json.changedAt),
      json.changedBy,
    );
  }

  toJSON<TJson>(valueToJSON: (value: T) => TJson): ChangedRecordJSON<TJson> {
    return {
      id: this.id,
      value: this.value === 'deleted' ? null : valueToJSON(this.value),
      changedAt: toInstantJson(this.changedAt),
      changedBy: this.changedBy,
    };
  }
}

export class RecordVersion {
  constructor(
    readonly id: string,
    readonly changedAt: Instant,
    readonly changedBy: string,
  ) {}

  static fromJSON(json: RecordVersionJSON): RecordVersion {
    return new RecordVersion(json.id, fromInstantJson(json.changedAt), json.changedBy);
  }

  toJSON(): RecordVersionJSON {
    return { id: this.id, changedAt: toInstantJson(this.changedAt), changedBy: this.changedBy };
  }
}

export type DeviceSyncFeedBackend =
  | { type: 'built-in' }
  | ({ type: 'custom' } & Pick<Backend, 'name' | 'url' | 'headers'>);

export class DeviceSyncFeedAccount {
  constructor(
    readonly identity: FeedIdentity,
    readonly backend: DeviceSyncFeedBackend,
  ) {}

  static fromJSON(json: DeviceSyncFeedAccountJSON): DeviceSyncFeedAccount {
    return new DeviceSyncFeedAccount(FeedIdentity.fromJSON(json.identity), json.backend);
  }

  toJSON(): DeviceSyncFeedAccountJSON {
    return { identity: this.identity.toJSON(), backend: this.backend };
  }
}

interface DeviceSyncFeedPatchFields {
  account: Changed<DeviceSyncFeedAccount | 'deleted'> | undefined;
  friends: ChangedRecord<Friend>[];
  receivedReactions: ChangedRecord<ReceivedReaction>[];
  sentReactions: ChangedRecord<SentReaction>[];
}

export class DeviceSyncFeedPatch implements DeviceSyncFeedPatchFields {
  readonly account: Changed<DeviceSyncFeedAccount | 'deleted'> | undefined;
  readonly friends: ChangedRecord<Friend>[];
  readonly receivedReactions: ChangedRecord<ReceivedReaction>[];
  readonly sentReactions: ChangedRecord<SentReaction>[];

  constructor(fields: Partial<DeviceSyncFeedPatchFields>) {
    this.account = fields.account;
    this.friends = fields.friends ?? [];
    this.receivedReactions = fields.receivedReactions ?? [];
    this.sentReactions = fields.sentReactions ?? [];
  }

  static fromJSON(json: DeviceSyncFeedPatchJSON): DeviceSyncFeedPatch {
    return new DeviceSyncFeedPatch({
      account:
        json.account &&
        Changed.fromJSON(json.account, (account) => (account ? DeviceSyncFeedAccount.fromJSON(account) : 'deleted')),
      friends: json.friends.map((x) => ChangedRecord.fromJSON(x, Friend.fromJSON)),
      receivedReactions: json.receivedReactions.map((x) => ChangedRecord.fromJSON(x, ReceivedReaction.fromJSON)),
      sentReactions: json.sentReactions.map((x) => ChangedRecord.fromJSON(x, SentReaction.fromJSON)),
    });
  }

  toJSON(): DeviceSyncFeedPatchJSON {
    return {
      account: this.account?.toJSON((account) => (account === 'deleted' ? null : account.toJSON())),
      friends: this.friends.map((x) => x.toJSON((friend) => friend.toJSON())),
      receivedReactions: this.receivedReactions.map((x) => x.toJSON((reaction) => reaction.toJSON())),
      sentReactions: this.sentReactions.map((x) => x.toJSON((reaction) => reaction.toJSON())),
    };
  }
}

class WorkoutTimers {
  constructor(
    readonly sessionId: string,
    readonly restTimer: RestTimer | undefined,
    readonly cardioTimer: { exerciseIndex: number; setIndex: number; startedAt: OffsetDateTime } | undefined,
  ) {}

  static fromSession({ id, restTimer, runningCardioSet }: Session): WorkoutTimers | undefined {
    const startedAt = runningCardioSet?.set.currentBlockStartTime;
    if (!restTimer && !startedAt) {
      return undefined;
    }
    const cardioTimer = runningCardioSet &&
      startedAt && { exerciseIndex: runningCardioSet.exerciseIndex, setIndex: runningCardioSet.setIndex, startedAt };
    return new WorkoutTimers(id, restTimer, cardioTimer);
  }

  addToSession(session: Session): Session {
    const withRestTimer = session.with({ restTimer: this.restTimer });
    if (!this.cardioTimer) {
      return withRestTimer;
    }
    const { exerciseIndex, setIndex, startedAt } = this.cardioTimer;
    const exercise = session.recordedExercises[exerciseIndex];
    return exercise instanceof RecordedCardioExercise
      ? withRestTimer.withExercise(
          exerciseIndex,
          exercise.withSet(setIndex, (set) => set.withTimerStarted(startedAt)),
        )
      : withRestTimer;
  }

  static fromJSON({ sessionId, restTimer, cardioTimer }: WorkoutTimersJSON): WorkoutTimers {
    return new WorkoutTimers(
      sessionId,
      restTimer &&
        new RestTimer(
          fromOffsetDateTimeJSON(restTimer.startedAt),
          restTimer.pausedAt && fromOffsetDateTimeJSON(restTimer.pausedAt),
        ),
      cardioTimer && { ...cardioTimer, startedAt: fromOffsetDateTimeJSON(cardioTimer.startedAt) },
    );
  }

  toJSON(): WorkoutTimersJSON {
    return {
      sessionId: this.sessionId,
      restTimer: this.restTimer && {
        startedAt: toOffsetDateTimeJSON(this.restTimer.startedAt),
        pausedAt: this.restTimer.pausedAt && toOffsetDateTimeJSON(this.restTimer.pausedAt),
      },
      cardioTimer: this.cardioTimer && {
        ...this.cardioTimer,
        startedAt: toOffsetDateTimeJSON(this.cardioTimer.startedAt),
      },
    };
  }
}

interface DeviceSyncPatchFields {
  sessions: ChangedRecord<Session>[];
  activeSessionId: Changed<string | undefined> | undefined;
  exercises: ChangedRecord<ExerciseDescriptor>[];
  programs: ChangedRecord<ProgramBlueprint>[];
  activeProgramId: Changed<string> | undefined;
  feed: DeviceSyncFeedPatch | undefined;
  isEndOfInitialSync: boolean;
  initialSyncProgress: number | undefined;
}

export class DeviceSyncPatch implements DeviceSyncPatchFields {
  readonly type = 'patch' as const;
  readonly sessions: ChangedRecord<Session>[];
  readonly activeSessionId: Changed<string | undefined> | undefined;
  readonly exercises: ChangedRecord<ExerciseDescriptor>[];
  readonly programs: ChangedRecord<ProgramBlueprint>[];
  readonly activeProgramId: Changed<string> | undefined;
  readonly feed: DeviceSyncFeedPatch | undefined;
  readonly isEndOfInitialSync: boolean;
  readonly initialSyncProgress: number | undefined;

  constructor(fields: Partial<DeviceSyncPatchFields>) {
    this.sessions = fields.sessions ?? [];
    this.activeSessionId = fields.activeSessionId;
    this.exercises = fields.exercises ?? [];
    this.programs = fields.programs ?? [];
    this.activeProgramId = fields.activeProgramId;
    this.feed = fields.feed;
    this.isEndOfInitialSync = fields.isEndOfInitialSync ?? false;
    this.initialSyncProgress = fields.initialSyncProgress;
  }

  static fromJSON(json: DeviceSyncPatchJSON): DeviceSyncPatch {
    const timers = json.workoutTimers && WorkoutTimers.fromJSON(json.workoutTimers);
    const sessionFromJSON = (sessionJson: SessionJSON) => {
      const session = Session.fromJSON(sessionJson);
      return timers?.sessionId === session.id ? timers.addToSession(session) : session;
    };
    return new DeviceSyncPatch({
      sessions: json.sessions.map((x) => ChangedRecord.fromJSON(x, sessionFromJSON)),
      activeSessionId: json.activeSessionId && Changed.fromJSON(json.activeSessionId, (id) => id ?? undefined),
      exercises: json.exercises.map((x) => ChangedRecord.fromJSON(x, fromExerciseDescriptorJSON)),
      programs: json.programs.map((x) => ChangedRecord.fromJSON(x, ProgramBlueprint.fromJSON)),
      activeProgramId: json.activeProgramId && Changed.fromJSON(json.activeProgramId, (id) => id),
      feed: json.feed && DeviceSyncFeedPatch.fromJSON(json.feed),
      isEndOfInitialSync: json.isEndOfInitialSync,
      initialSyncProgress: json.initialSyncProgress,
    });
  }

  toJSON(): DeviceSyncPatchJSON {
    const [workoutTimers] = this.sessions.flatMap(
      ({ value }) => (value === 'deleted' ? undefined : WorkoutTimers.fromSession(value)) ?? [],
    );
    return {
      type: 'patch',
      sessions: this.sessions.map((x) => x.toJSON((session) => session.toJSON())),
      workoutTimers: workoutTimers?.toJSON(),
      activeSessionId: this.activeSessionId?.toJSON((id) => id ?? null),
      exercises: this.exercises.map((x) => x.toJSON(toExerciseDescriptorJSON)),
      programs: this.programs.map((x) => x.toJSON((program) => program.toJSON())),
      activeProgramId: this.activeProgramId?.toJSON((id) => id),
      feed: this.feed?.toJSON(),
      isEndOfInitialSync: this.isEndOfInitialSync,
      initialSyncProgress: this.initialSyncProgress,
    };
  }
}

export type DeviceSyncRecordType = DeviceSyncRecordTypeJSON;

export class DeviceSyncDriftCheck {
  readonly type = 'driftCheck' as const;

  /** Only has the types of records that both devices sync. */
  constructor(readonly hashes: Partial<Record<DeviceSyncRecordType, string>>) {}

  static fromJSON(json: DeviceSyncDriftCheckJSON): DeviceSyncDriftCheck {
    return new DeviceSyncDriftCheck(json.hashes);
  }

  toJSON(): DeviceSyncDriftCheckJSON {
    return { type: 'driftCheck', version: 2, hashes: this.hashes };
  }
}

export class DeviceSyncRecordVersions {
  readonly type = 'recordVersions' as const;

  constructor(readonly versions: Partial<Record<DeviceSyncRecordType, RecordVersion[]>>) {}

  static fromJSON(json: DeviceSyncRecordVersionsJSON): DeviceSyncRecordVersions {
    return new DeviceSyncRecordVersions(mapValues(json.versions, (records) => records.map(RecordVersion.fromJSON)));
  }

  toJSON(): DeviceSyncRecordVersionsJSON {
    return {
      type: 'recordVersions',
      versions: mapValues(this.versions, (records) => records.map((x) => x.toJSON())),
    };
  }
}

export class DeviceSyncRotateKey {
  readonly type = 'rotateKey' as const;

  constructor(
    readonly deviceName: string,
    readonly newEncryptionKey: AesKey,
  ) {}

  static fromJSON(json: DeviceSyncRotateKeyJSON): DeviceSyncRotateKey {
    return new DeviceSyncRotateKey(json.deviceName, fromAesKeyJSON(json.newEncryptionKey));
  }

  toJSON(): DeviceSyncRotateKeyJSON {
    return { type: 'rotateKey', deviceName: this.deviceName, newEncryptionKey: toAesKeyJSON(this.newEncryptionKey) };
  }
}

export class DeviceSyncAddDevice {
  readonly type = 'addDevice' as const;

  constructor(
    readonly deviceSyncId: string,
    readonly deviceName: string,
    readonly encryptionKey: AesKey,
    readonly syncsFeed: boolean,
  ) {}

  static fromJSON(json: DeviceSyncAddDeviceJSON): DeviceSyncAddDevice {
    return new DeviceSyncAddDevice(
      json.deviceSyncId,
      json.deviceName,
      fromAesKeyJSON(json.encryptionKey),
      json.syncsFeed,
    );
  }

  toJSON(): DeviceSyncAddDeviceJSON {
    return {
      type: 'addDevice',
      version: 2,
      deviceSyncId: this.deviceSyncId,
      deviceName: this.deviceName,
      encryptionKey: toAesKeyJSON(this.encryptionKey),
      syncsFeed: this.syncsFeed,
    };
  }
}

export class DeviceSyncRemoveDevice {
  readonly type = 'removeDevice' as const;

  constructor(
    readonly deviceSyncId: string,
    readonly newEncryptionKeys: Record<string, AesKey>,
  ) {}

  static fromJSON(json: DeviceSyncRemoveDeviceJSON): DeviceSyncRemoveDevice {
    return new DeviceSyncRemoveDevice(json.deviceSyncId, mapValues(json.newEncryptionKeys, fromAesKeyJSON));
  }

  toJSON(): DeviceSyncRemoveDeviceJSON {
    return {
      type: 'removeDevice',
      deviceSyncId: this.deviceSyncId,
      newEncryptionKeys: mapValues(this.newEncryptionKeys, toAesKeyJSON),
    };
  }
}

/** Sent by the new device once it has saved the initial sync, or if the user cancels pairing on it. */
export class DeviceSyncPairingResult {
  readonly type = 'pairingResult' as const;

  constructor(readonly result: DeviceSyncPairingResultJSON['result']) {}

  static fromJSON(json: DeviceSyncPairingResultJSON): DeviceSyncPairingResult {
    return new DeviceSyncPairingResult(json.result);
  }

  toJSON(): DeviceSyncPairingResultJSON {
    return { type: 'pairingResult', result: this.result };
  }
}

export type DeviceSyncMessageContents =
  | DeviceSyncPatch
  | DeviceSyncDriftCheck
  | DeviceSyncRecordVersions
  | DeviceSyncRotateKey
  | DeviceSyncAddDevice
  | DeviceSyncRemoveDevice
  | DeviceSyncPairingResult;

export function fromDeviceSyncMessageContentsJSON(json: DeviceSyncMessageContentsJSON): DeviceSyncMessageContents {
  return match(json)
    .returnType<DeviceSyncMessageContents>()
    .with({ type: 'patch' }, DeviceSyncPatch.fromJSON)
    .with({ type: 'driftCheck' }, DeviceSyncDriftCheck.fromJSON)
    .with({ type: 'recordVersions' }, DeviceSyncRecordVersions.fromJSON)
    .with({ type: 'rotateKey' }, DeviceSyncRotateKey.fromJSON)
    .with({ type: 'addDevice' }, DeviceSyncAddDevice.fromJSON)
    .with({ type: 'removeDevice' }, DeviceSyncRemoveDevice.fromJSON)
    .with({ type: 'pairingResult' }, DeviceSyncPairingResult.fromJSON)
    .exhaustive();
}

export class DeviceSyncMessage {
  constructor(
    readonly messageId: string,
    readonly senderDeviceSyncId: string,
    readonly sentAt: Instant,
    readonly contents: DeviceSyncMessageContents,
  ) {}

  static fromJSON(json: DeviceSyncMessageJSON): DeviceSyncMessage {
    return new DeviceSyncMessage(
      json.messageId,
      json.senderDeviceSyncId,
      fromInstantJson(json.sentAt),
      fromDeviceSyncMessageContentsJSON(json.contents),
    );
  }

  toJSON(): DeviceSyncMessageJSON {
    return {
      messageId: this.messageId,
      senderDeviceSyncId: this.senderDeviceSyncId,
      sentAt: toInstantJson(this.sentAt),
      contents: this.contents.toJSON(),
    };
  }
}

/** A piece of the JSON of a `DeviceSyncMessage`. Every message is sent as one or more parts. */
export class DeviceSyncMessagePart {
  constructor(
    readonly messageId: string,
    readonly partIndex: number,
    readonly partCount: number,
    readonly data: Uint8Array,
  ) {}

  static fromJSON(json: DeviceSyncMessagePartJSON): DeviceSyncMessagePart {
    return new DeviceSyncMessagePart(
      json.messageId,
      json.partIndex,
      json.partCount,
      fromBase64Uint8ArrayJSON(json.data),
    );
  }

  toJSON(): DeviceSyncMessagePartJSON {
    return {
      messageId: this.messageId,
      partIndex: this.partIndex,
      partCount: this.partCount,
      data: toBase64Uint8ArrayJSON(this.data),
    };
  }
}

/**
 * Sent by the device that scans the QR code, encrypted with the RSA public key in the QR code. The sender
 * then waits for a `rotateKey` with the other device's AES key before sending the initial sync.
 */
export class PairInvite {
  constructor(
    readonly senderDeviceSyncId: string,
    readonly senderDeviceName: string,
    readonly senderEncryptionKey: AesKey,
  ) {}

  static fromJSON(json: PairInviteJSON): PairInvite {
    return new PairInvite(json.senderDeviceSyncId, json.senderDeviceName, fromAesKeyJSON(json.senderEncryptionKey));
  }

  toJSON(): PairInviteJSON {
    return {
      senderDeviceSyncId: this.senderDeviceSyncId,
      senderDeviceName: this.senderDeviceName,
      senderEncryptionKey: toAesKeyJSON(this.senderEncryptionKey),
    };
  }
}

export interface DeviceSyncIdentity {
  deviceSyncId: string;
  name: string;
  secret: string;
  decryptionKey: AesKey;
}

export interface DeviceSyncReceiver {
  deviceSyncId: string;
  name: string;
  aesKey: AesKey;
  lastHeardFromAt: Instant;
  /** False for a device that never receives the feed account, friends or cheers. */
  syncsFeed: boolean;
}

/** The pairing states that survive an app restart, because the initial sync can take a while. */
export type InitialSyncPairingState =
  | {
      type: 'sending-initial-sync';
      receiverDeviceSyncId: string;
      syncsFeed: boolean;
      isConnected: boolean;
      /** How many records the initial sync has. Missing until they are queued. */
      recordCount?: number;
      /** The new device has not said yet that it has saved the initial sync. */
      isSent?: boolean;
    }
  | {
      type: 'receiving-initial-sync';
      senderDeviceSyncId: string;
      isConnectionConfirmed: boolean;
      /** Adds the workouts on this device to the other devices, instead of deleting them. */
      keepsWorkouts: boolean;
    };

/** The feed account that this device had before pairing, until the server has deleted the account. */
export interface FeedAccountToDelete {
  id: string;
  password: string;
  backend: DeviceSyncFeedBackend;
}

function mapValues<TKey extends string, T, TResult>(
  record: Partial<Record<TKey, T>>,
  map: (value: T) => TResult,
): Record<TKey, TResult> {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, map(value as T)])) as Record<
    TKey,
    TResult
  >;
}
