import { AddEffectFn } from '@/store/store';
import {
  closeSession,
  deleteExercise,
  deleteStoredSession,
  autoFinishWorkout,
  initializeStoredSessionsStateSlice,
  loadBuiltInExerciseCatalog,
  openSession,
  putStoredSession,
  restoreExercise,
  selectActiveSession,
  selectSession,
  sessionFinished,
  sessionsChanged,
  setActiveSessionId,
  setBuiltInExercises,
  setExercises,
  setHiddenBuiltInIds,
  setIsHydrated,
  switchToNormalWorkout,
  updateExercise,
  updateStoredSession,
  upsertExercises,
  upsertStoredSessions,
} from './index';
import { autoFinishSyncedWorkout } from '@/store/device-sync';
import { commitSyncedChange } from '@/store/device-sync/commit-synced-change';
import { fetchUpcomingSessions } from '@/store/program';
import { addUnpublishedSessionId } from '@/store/feed';
import { setStatsIsDirty } from '@/store/stats';
import { setPreferredLanguage } from '@/store/settings';
import { endSyncedWorkout, toRecordIds } from '@liftlog/sync/db/device-sync-records';
import { exercisesSchema } from '@liftlog/database/schema';
import { upsert } from '@liftlog/database/helpers';
import { deleteSession, readActiveSession, setActiveSession, writeSession } from '@liftlog/database/sessions';
import { readSyncedWorkoutId } from '@liftlog/sync/db/synced-workout';
import { eq } from 'drizzle-orm';
import { toRecord } from '@/utils/reduce';
import { fromExerciseDescriptorJSON, toExerciseDescriptorJSON } from '@liftlog/models/exercise-models';
import { loadBuiltInExercises } from '@/services/exercise-catalog';
import { OffsetDateTime } from '@js-joda/core';
import { migrateLegacyCurrentSession } from '@/store/stored-sessions/legacy-current-session';

// Built-ins the user deleted, so they stay hidden across restarts and locale switches.
const hiddenBuiltInExerciseIdsStorageKey = 'HiddenBuiltInExerciseIdList';
export function applyStoredSessionsEffects(addEffect: AddEffectFn) {
  // Dispatched AFTER settings, so we can safely access settings
  addEffect(
    initializeStoredSessionsStateSlice,
    async (_, { cancelActiveListeners, getState, dispatch, extra: { keyValueStore, db, logger, tolgee } }) => {
      cancelActiveListeners();
      if (!getState().settings.isHydrated) {
        throw new Error('Settings must be hydrated before stored sessions');
      }
      await logger.time('initializeStoredSessions', async () => {
        const activeSession = readActiveSession(db);
        const now = OffsetDateTime.now();
        if (activeSession?.isDueToAutoFinishAt(now) && readSyncedWorkoutId(db) !== activeSession.id) {
          const finished = activeSession.finishedAsOf(now);
          db.transaction((tx) => {
            writeSession(tx, finished);
            setActiveSession(tx, undefined);
          });
          dispatch(openSession(finished));
          dispatch(sessionFinished(finished.id));
        } else if (activeSession) {
          // Only when there is one: dispatching `undefined` would clear every flag in the table, and a
          // kill between that write and the migration below would lose the workout in progress.
          dispatch(openSession(activeSession));
          dispatch(setActiveSessionId(activeSession.id));
        }
      });

      await migrateLegacyCurrentSession(dispatch, getState, keyValueStore, logger, tolgee);

      const savedExercises = (await db.select().from(exercisesSchema)).reduce(
        toRecord(
          (x) => x.id,
          (x) => fromExerciseDescriptorJSON(x.payload),
        ),
        {},
      );
      dispatch(setExercises(savedExercises));

      const hiddenBuiltInIds = JSON.parse(
        (await keyValueStore.getItem(hiddenBuiltInExerciseIdsStorageKey)) ?? '[]',
      ) as string[];
      dispatch(setHiddenBuiltInIds(hiddenBuiltInIds));

      dispatch(setIsHydrated(true));
      dispatch(fetchUpcomingSessions());
      dispatch(loadBuiltInExerciseCatalog());
    },
  );

  addEffect(loadBuiltInExerciseCatalog, async (_, { cancelActiveListeners, getState, dispatch, signal }) => {
    cancelActiveListeners();
    const builtInExercises = await loadBuiltInExercises(getState().settings.preferredLanguage);
    if (signal.aborted) {
      return;
    }
    dispatch(setBuiltInExercises(builtInExercises));
  });

  addEffect(setPreferredLanguage, async (_, { getState, dispatch }) => {
    if (getState().storedSessions.isHydrated) {
      dispatch(loadBuiltInExerciseCatalog());
    }
  });

  // Completion, not content: a session is only exported and queued for the feed once the user is done
  // with it, otherwise every recorded set would fire a health export.
  addEffect(sessionFinished, async (action, { getState, dispatch, extra: { db, healthExportService, logger } }) => {
    const state = getState();
    const openWorkout = selectSession(state, action.payload);
    if (!openWorkout) {
      return;
    }

    const isActive = state.storedSessions.activeSessionId === openWorkout.id;
    const workout = isActive ? openWorkout.finishedAsOf(OffsetDateTime.now()) : openWorkout;
    if (isActive) {
      dispatch(setActiveSessionId(undefined));
    }
    // Written here rather than left to the persist effect, so whoever re-reads on the revision bump sees it.
    commitSyncedChange(db, dispatch, (tx) => {
      writeSession(tx, workout);
      return [...toRecordIds('sessions', [workout.id]), ...endSyncedWorkout(tx, workout.id)];
    });
    dispatch(sessionsChanged());
    dispatch(closeSession(workout.id));
    dispatch(addUnpublishedSessionId(workout.id));
    dispatch(setStatsIsDirty(true));
    dispatch(fetchUpcomingSessions());

    if (!state.settings.exportToHealthAggregator || !healthExportService.canExport()) {
      return;
    }
    try {
      await healthExportService.exportWorkout(
        state.settings.showBodyweight ? workout : workout.with({ bodyweight: undefined }),
      );
    } catch (e) {
      logger.error('Failed to sync to health aggregator', e);
    }
  });

  addEffect(switchToNormalWorkout, (action, { getState, dispatch, extra: { sessionService } }) => {
    const session = selectSession(getState(), action.payload);
    if (!session?.deload) {
      return;
    }
    dispatch(putStoredSession(sessionService.restoreNormalSession(session)));
  });

  addEffect(autoFinishWorkout, (_, { getState, dispatch, extra: { db } }) => {
    const activeSession = selectActiveSession(getState());
    if (!activeSession?.isDueToAutoFinishAt(OffsetDateTime.now())) {
      return;
    }
    dispatch(
      readSyncedWorkoutId(db) === activeSession.id ? autoFinishSyncedWorkout() : sessionFinished(activeSession.id),
    );
  });

  addEffect(deleteStoredSession, async (action, { dispatch, extra: { logger, db } }) => {
    await logger.time('deleteStoredSession', async () => {
      commitSyncedChange(db, dispatch, (tx) => {
        deleteSession(tx, action.payload);
        return [...toRecordIds('sessions', [action.payload]), ...endSyncedWorkout(tx, action.payload)];
      });
    });
    dispatch(sessionsChanged());
  });
  addEffect(deleteStoredSession, async (action, { stateAfterReduce, extra: { healthExportService, logger } }) => {
    const workoutId = action.payload;
    if (!stateAfterReduce.settings.exportToHealthAggregator || !healthExportService.canExport()) {
      return;
    }
    try {
      await healthExportService.deleteWorkout(workoutId);
    } catch (e) {
      logger.error('Failed to delete workout from HealthConnect', e);
    }
  });

  // Content only. The `active` flag has a single writer below, so a recorded set never touches it.
  addEffect([putStoredSession, updateStoredSession], async (action, { dispatch, getState, extra: { db, logger } }) => {
    const sessionId = putStoredSession.match(action)
      ? action.payload.id
      : updateStoredSession.match(action)
        ? action.payload.sessionId
        : undefined;
    const isTimerCheckpoint = updateStoredSession.match(action) && action.payload.isTimerCheckpoint;
    // Read at write time rather than from stateAfterReduce, so a slow write still stores the newest
    // content if a later edit overtakes it.
    const session = sessionId === undefined ? undefined : selectSession(getState(), sessionId);
    if (!session) {
      return;
    }
    await logger.time('persistStoredSession', async () => {
      commitSyncedChange(db, dispatch, (tx) => {
        writeSession(tx, session);
        return isTimerCheckpoint ? [] : toRecordIds('sessions', [session.id]);
      });
    });
  });

  // The only writer of `active`. It writes the session's content too, so it does not depend on the effect
  // above having written the row first - the two are dispatched together and race.
  addEffect(setActiveSessionId, async (action, { getState, dispatch, extra: { db, logger } }) => {
    await logger.time('setActiveSessionId', async () => {
      const session = action.payload === undefined ? undefined : selectSession(getState(), action.payload);
      db.transaction((tx) => setActiveSession(tx, session));
    });
    dispatch(sessionsChanged());
  });

  addEffect(upsertStoredSessions, async (action, { cancelActiveListeners, dispatch, extra: { db, logger } }) => {
    cancelActiveListeners();
    await logger.time('upsertStoredSessions', async () => {
      // Restored sessions are never active - a backup should not resume someone else's workout, and an
      // in-progress workout on this device keeps its flag because writing content never touches it.
      commitSyncedChange(db, dispatch, (tx) => {
        action.payload.forEach((session) => writeSession(tx, session));
        return toRecordIds(
          'sessions',
          action.payload.map((x) => x.id),
        );
      });
    });
    dispatch(sessionsChanged());
  });

  addEffect(deleteExercise, async (action, { dispatch, stateAfterReduce, extra: { db, keyValueStore } }) => {
    if (stateAfterReduce.storedSessions.builtInExercises[action.payload]) {
      // Built-ins are tombstoned rather than removed; their override row (if any) is kept for undo.
      await keyValueStore.setItem(
        hiddenBuiltInExerciseIdsStorageKey,
        JSON.stringify(stateAfterReduce.storedSessions.hiddenBuiltInIds),
      );
    } else {
      commitSyncedChange(db, dispatch, (tx) => {
        tx.delete(exercisesSchema).where(eq(exercisesSchema.id, action.payload)).run();
        return toRecordIds('exercises', [action.payload]);
      });
    }
  });

  addEffect(restoreExercise, async (_, { stateAfterReduce, extra: { keyValueStore } }) => {
    await keyValueStore.setItem(
      hiddenBuiltInExerciseIdsStorageKey,
      JSON.stringify(stateAfterReduce.storedSessions.hiddenBuiltInIds),
    );
  });

  addEffect(updateExercise, (action, { dispatch, extra: { db } }) => {
    const { id, exercise } = action.payload;
    commitSyncedChange(db, dispatch, (tx) => {
      upsert(tx, exercisesSchema, [{ id, payload: toExerciseDescriptorJSON(exercise) }]);
      return toRecordIds('exercises', [id]);
    });
  });

  addEffect(upsertExercises, (action, { dispatch, extra: { db } }) => {
    commitSyncedChange(db, dispatch, (tx) => {
      upsert(
        tx,
        exercisesSchema,
        Object.entries(action.payload).map(([id, exercise]) => ({ id, payload: toExerciseDescriptorJSON(exercise) })),
      );
      return toRecordIds('exercises', Object.keys(action.payload));
    });
  });

  // Only for exercises that came from the database. No other device is told about them.
  addEffect(setExercises, async (action, { stateAfterReduce, extra: { db } }) => {
    if (!stateAfterReduce.storedSessions.isHydrated) {
      return;
    }
    const rows = Object.entries(action.payload).map(([id, exercise]) => ({
      id,
      payload: toExerciseDescriptorJSON(exercise),
    }));
    db.transaction((tx) => {
      tx.delete(exercisesSchema).run();
      if (rows.length) {
        tx.insert(exercisesSchema).values(rows).run();
      }
    });
  });
}
