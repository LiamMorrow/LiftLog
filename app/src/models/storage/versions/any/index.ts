// Add each json version here, we use this type to allow us to migrate over time

import {
  sessionBlueprintMigrations,
  sessionMigrations,
  programBlueprintMigrations,
  exerciseDescriptorMigrations,
  feedIdentityMigrations,
  followRequestInboxMessageMigrations,
  friendMigrations,
  sessionUserEventMigrations,
  inboxMessageMigrations,
  userEventMigrations,
  sharedItemMigrations,
  aiPlanMigrations,
  receivedReactionMigrations,
  sentReactionMigrations,
  deviceSyncMessageContentsMigrations,
  deviceSyncMessageMigrations,
  pairInviteMigrations,
} from '@/models/storage/versions/migrations';

export type AnyVersionSessionJSON = typeof sessionMigrations.$anyType;
export type AnyVersionSessionBlueprintJSON = typeof sessionBlueprintMigrations.$anyType;

export type AnyVersionProgramBlueprintJSON = typeof programBlueprintMigrations.$anyType;
export type AnyVersionExerciseDescriptorJSON = typeof exerciseDescriptorMigrations.$anyType;
export type AnyVersionFeedIdentityJSON = typeof feedIdentityMigrations.$anyType;
export type AnyVersionFollowRequestInboxMessageJSON = typeof followRequestInboxMessageMigrations.$anyType;
export type AnyVersionFriendJSON = typeof friendMigrations.$anyType;
export type AnyVersionSessionUserEventJSON = typeof sessionUserEventMigrations.$anyType;
export type AnyVersionUserEventJSON = typeof userEventMigrations.$anyType;

export type AnyVersionInboxMessageJSON = typeof inboxMessageMigrations.$anyType;

export type AnyVersionReceivedReactionJSON = typeof receivedReactionMigrations.$anyType;
export type AnyVersionSentReactionJSON = typeof sentReactionMigrations.$anyType;

export type AnyVersionSharedItemJSON = typeof sharedItemMigrations.$anyType;

export type AnyVersionAiPlanJSON = typeof aiPlanMigrations.$anyType;

export type AnyVersionDeviceSyncMessageContentsJSON = typeof deviceSyncMessageContentsMigrations.$anyType;
export type AnyVersionDeviceSyncMessageJSON = typeof deviceSyncMessageMigrations.$anyType;
export type AnyVersionPairInviteJSON = typeof pairInviteMigrations.$anyType;
