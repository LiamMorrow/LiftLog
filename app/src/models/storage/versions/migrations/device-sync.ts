import type * as Initial from '@/models/storage/versions/initial';
import type * as Latest from '@/models/storage/versions/latest';
import { programBlueprintMigrations } from '@/models/storage/versions/migrations/blueprint';
import { exerciseDescriptorMigrations } from '@/models/storage/versions/migrations/exercise-descriptor';
import {
  feedIdentityMigrations,
  friendMigrations,
  receivedReactionMigrations,
  sentReactionMigrations,
} from '@/models/storage/versions/migrations/feed';
import { createMigrations } from '@/models/storage/versions/migrations/migrator';
import { sessionMigrations } from '@/models/storage/versions/migrations/session';
import { match } from 'ts-pattern';

const changedSessionMigrations = createMigrations<Initial.ChangedRecordJSON<Initial.SessionJSON>>()
  .dependsOn({ value: sessionMigrations })
  .build<Latest.ChangedRecordJSON<Latest.SessionJSON>>();

const changedExerciseMigrations = createMigrations<Initial.ChangedRecordJSON<Initial.ExerciseDescriptorJSON>>()
  .dependsOn({ value: exerciseDescriptorMigrations })
  .build<Latest.ChangedRecordJSON<Latest.ExerciseDescriptorJSON>>();

const changedProgramMigrations = createMigrations<Initial.ChangedRecordJSON<Initial.ProgramBlueprintJSON>>()
  .dependsOn({ value: programBlueprintMigrations })
  .build<Latest.ChangedRecordJSON<Latest.ProgramBlueprintJSON>>();

const changedFriendMigrations = createMigrations<Initial.ChangedRecordJSON<Initial.FriendJSON>>()
  .dependsOn({ value: friendMigrations })
  .build<Latest.ChangedRecordJSON<Latest.FriendJSON>>();

const changedReceivedReactionMigrations = createMigrations<Initial.ChangedRecordJSON<Initial.ReceivedReactionJSON>>()
  .dependsOn({ value: receivedReactionMigrations })
  .build<Latest.ChangedRecordJSON<Latest.ReceivedReactionJSON>>();

const changedSentReactionMigrations = createMigrations<Initial.ChangedRecordJSON<Initial.SentReactionJSON>>()
  .dependsOn({ value: sentReactionMigrations })
  .build<Latest.ChangedRecordJSON<Latest.SentReactionJSON>>();

const feedAccountMigrations = createMigrations<Initial.DeviceSyncFeedAccountJSON>()
  .dependsOn({ identity: feedIdentityMigrations })
  .build<Latest.DeviceSyncFeedAccountJSON>();

const changedFeedAccountMigrations = createMigrations<Initial.ChangedJSON<Initial.DeviceSyncFeedAccountJSON | null>>()
  .dependsOn({ value: feedAccountMigrations })
  .build<Latest.ChangedJSON<Latest.DeviceSyncFeedAccountJSON | null>>();

const feedPatchMigrations = createMigrations<Initial.DeviceSyncFeedPatchJSON>()
  .dependsOn({
    account: changedFeedAccountMigrations,
    friends: changedFriendMigrations,
    receivedReactions: changedReceivedReactionMigrations,
    sentReactions: changedSentReactionMigrations,
  })
  .build<Latest.DeviceSyncFeedPatchJSON>();

export const deviceSyncPatchMigrations = createMigrations<Initial.DeviceSyncPatchJSON>()
  .dependsOn({
    sessions: changedSessionMigrations,
    exercises: changedExerciseMigrations,
    programs: changedProgramMigrations,
    feed: feedPatchMigrations,
  })
  .build<Latest.DeviceSyncPatchJSON>();

export const deviceSyncDriftCheckMigrations =
  createMigrations<Initial.DeviceSyncDriftCheckJSON>().build<Latest.DeviceSyncDriftCheckJSON>();
export const deviceSyncRecordVersionsMigrations =
  createMigrations<Initial.DeviceSyncRecordVersionsJSON>().build<Latest.DeviceSyncRecordVersionsJSON>();
export const deviceSyncRotateKeyMigrations =
  createMigrations<Initial.DeviceSyncRotateKeyJSON>().build<Latest.DeviceSyncRotateKeyJSON>();
export const deviceSyncAddDeviceMigrations =
  createMigrations<Initial.DeviceSyncAddDeviceJSON>().build<Latest.DeviceSyncAddDeviceJSON>();
export const deviceSyncRemoveDeviceMigrations =
  createMigrations<Initial.DeviceSyncRemoveDeviceJSON>().build<Latest.DeviceSyncRemoveDeviceJSON>();
export const deviceSyncPairingResultMigrations =
  createMigrations<Initial.DeviceSyncPairingResultJSON>().build<Latest.DeviceSyncPairingResultJSON>();

const messageContentsChains = [
  deviceSyncPatchMigrations,
  deviceSyncDriftCheckMigrations,
  deviceSyncRecordVersionsMigrations,
  deviceSyncRotateKeyMigrations,
  deviceSyncAddDeviceMigrations,
  deviceSyncRemoveDeviceMigrations,
  deviceSyncPairingResultMigrations,
];
type MessageContentsChain = (typeof messageContentsChains)[number];

export const deviceSyncMessageContentsMigrations = {
  $anyType: undefined! as MessageContentsChain['$anyType'],
  $finalType: undefined! as Latest.DeviceSyncMessageContentsJSON,
  migrate: (value: MessageContentsChain['$anyType']): Latest.DeviceSyncMessageContentsJSON =>
    match(value)
      .returnType<Latest.DeviceSyncMessageContentsJSON>()
      .with({ type: 'patch' }, (x) => deviceSyncPatchMigrations.migrate(x))
      .with({ type: 'driftCheck' }, (x) => deviceSyncDriftCheckMigrations.migrate(x))
      .with({ type: 'recordVersions' }, (x) => deviceSyncRecordVersionsMigrations.migrate(x))
      .with({ type: 'rotateKey' }, (x) => deviceSyncRotateKeyMigrations.migrate(x))
      .with({ type: 'addDevice' }, (x) => deviceSyncAddDeviceMigrations.migrate(x))
      .with({ type: 'removeDevice' }, (x) => deviceSyncRemoveDeviceMigrations.migrate(x))
      .with({ type: 'pairingResult' }, (x) => deviceSyncPairingResultMigrations.migrate(x))
      .exhaustive(),
};

type AnyVersionMessage = Omit<Initial.DeviceSyncMessageJSON, 'contents'> & {
  contents: typeof deviceSyncMessageContentsMigrations.$anyType;
};

export const deviceSyncMessageMigrations = {
  $anyType: undefined! as AnyVersionMessage,
  $finalType: undefined! as Latest.DeviceSyncMessageJSON,
  migrate: (value: AnyVersionMessage): Latest.DeviceSyncMessageJSON => ({
    ...value,
    contents: deviceSyncMessageContentsMigrations.migrate(value.contents),
  }),
};

export const pairInviteMigrations = createMigrations<Initial.PairInviteJSON>().build<Latest.PairInviteJSON>();
