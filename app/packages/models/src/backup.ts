import { ProgramBlueprint } from './blueprint-models';
import { FeedIdentity, Friend, SessionUserEvent } from './feed-models';
import { Session } from './session-models';
import { ExerciseDescriptor } from './exercise-models';

export interface FeedBackupData {
  identity: FeedIdentity;
  feedItems: SessionUserEvent[];
  friends: Friend[];
}

export interface BackupData {
  workouts: Session[];
  programs: Record<string, ProgramBlueprint>;
  exercises?: Record<string, ExerciseDescriptor>;
  feed?: FeedBackupData;
}
