import { readFeedAccount } from '@liftlog/sync/db/device-sync-records';
import { readActiveProgramId, readPrograms } from '@liftlog/database/programs';
import { readSyncedWorkoutId } from '@liftlog/sync/db/synced-workout';
import type { AppliedPatch } from '@liftlog/sync/device-sync/apply-patch';
import { ChangedRecord, DeviceSyncFeedAccount, DeviceSyncFeedPatch } from '@liftlog/models/device-sync-models';
import { ExerciseDescriptor } from '@liftlog/models/exercise-models';
import { RemoteData } from '@liftlog/models/remote';
import { Session } from '@liftlog/models/session-models';
import { initializeBackendsStateSlice } from '@/store/backends';
import type { DeviceSyncContext } from '@/store/device-sync/pairing-effects';
import { showWorkoutInProgress } from '@/store/device-sync/show-workout-in-progress';
import { patchFeedState, putFriends, removeFriends, rotateFeedKey, setIdentity } from '@/store/feed';
import { fetchUpcomingSessions, setActivePlan, setSavedPlans, upsertSavedPlans } from '@/store/program';
import { closeSession, openSession, sessionsChanged, setActiveSessionId, setExercises } from '@/store/stored-sessions';

/** Updates the store with changes that are already in the database. */
export function showPatch(
  context: DeviceSyncContext,
  { changes, previousSyncedWorkoutId, previousFeedAccount, hasLostFeedKey }: AppliedPatch,
) {
  const {
    dispatch,
    extra: { db },
  } = context;
  showSessions(context, changes.sessions);
  showWorkoutInProgress(context, { previousSyncedWorkoutId, receivedSessions: changes.sessions });
  const syncedWorkoutId = readSyncedWorkoutId(db);
  const hasFinishedSessionChanges =
    changes.activeSessionId !== undefined || changes.sessions.some((x) => x.id !== syncedWorkoutId);
  if (hasFinishedSessionChanges) {
    dispatch(sessionsChanged());
  }
  showExercises(context, changes.exercises);
  if (changes.programs.length || changes.activeProgramId) {
    showPrograms(context);
  }
  if (hasFinishedSessionChanges || changes.programs.length || changes.activeProgramId) {
    dispatch(fetchUpcomingSessions());
  }
  if (changes.feed) {
    showFeed(context, changes.feed, previousFeedAccount);
  }
  if (hasLostFeedKey) {
    dispatch(rotateFeedKey());
  }
}

function showSessions({ dispatch, getState }: DeviceSyncContext, changes: ChangedRecord<Session>[]) {
  for (const { id, value } of changes) {
    const { activeSessionId, openSessions } = getState().storedSessions;
    if (value === 'deleted') {
      if (activeSessionId === id) {
        dispatch(setActiveSessionId(undefined));
      }
      dispatch(closeSession(id));
    } else if (openSessions[id]) {
      dispatch(openSession(value));
    }
  }
}

function showExercises({ dispatch, getState }: DeviceSyncContext, changes: ChangedRecord<ExerciseDescriptor>[]) {
  if (!changes.length) {
    return;
  }
  const exercises = { ...getState().storedSessions.savedExercises };
  for (const { id, value } of changes) {
    if (value === 'deleted') {
      delete exercises[id];
    } else {
      exercises[id] = value;
    }
  }
  dispatch(setExercises(exercises));
}

/** Screens read the active plan while this runs, and it has to exist after every dispatch. */
export function showPrograms({ dispatch, extra: { db } }: DeviceSyncContext) {
  const programs = readPrograms(db);
  const activePlanId = readActiveProgramId(db) ?? Object.keys(programs)[0];
  if (activePlanId) {
    dispatch(upsertSavedPlans(programs));
    dispatch(setActivePlan({ activePlanId }));
    dispatch(setSavedPlans(programs));
  }
}

function showFeed(
  { dispatch, getState, extra: { db } }: DeviceSyncContext,
  { account: accountChange, friends, receivedReactions, sentReactions }: DeviceSyncFeedPatch,
  previousAccount: DeviceSyncFeedAccount | undefined,
) {
  if (accountChange) {
    const account = readFeedAccount(db);
    const isSameAccount =
      account?.identity.id === previousAccount?.identity.id &&
      JSON.stringify(account?.backend) === JSON.stringify(previousAccount?.backend);
    if (!isSameAccount) {
      dispatch(initializeBackendsStateSlice());
      return;
    }
    if (account) {
      dispatch(setIdentity(RemoteData.success(account.identity)));
    }
  }
  const { deletedIds, values } = splitDeleted(friends);
  if (deletedIds.length) {
    dispatch(removeFriends(deletedIds));
  }
  if (values.length) {
    dispatch(putFriends(values));
  }
  if (receivedReactions.length || sentReactions.length) {
    const { feed } = getState();
    dispatch(
      patchFeedState({
        receivedReactions: withChanges(feed.receivedReactions, receivedReactions),
        sentReactions: withChanges(feed.sentReactions, sentReactions),
      }),
    );
  }
}

function withChanges<T>(current: Record<string, T>, changes: ChangedRecord<T>[]): Record<string, T> {
  const deletedIds = new Set(splitDeleted(changes).deletedIds);
  const changed = changes.flatMap(({ id, value }) => (value === 'deleted' ? [] : [[id, value] as const]));
  return Object.fromEntries([...Object.entries(current).filter(([id]) => !deletedIds.has(id)), ...changed]);
}

function splitDeleted<T>(changes: ChangedRecord<T>[]) {
  return {
    deletedIds: changes.filter((x) => x.value === 'deleted').map((x) => x.id),
    values: changes.flatMap(({ value }) => (value === 'deleted' ? [] : [value])),
  };
}
