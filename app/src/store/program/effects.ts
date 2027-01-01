import { BuiltInPrograms } from '@liftlog/models/built-in-programs';
import { RemoteData } from '@liftlog/models/remote';
import { ProgramBlueprint } from '@liftlog/models/blueprint-models';
import { AddEffectFn, AppDispatch, RootState } from '@/store/store';
import { commitSyncedChange } from '@/store/device-sync/commit-synced-change';
import {
  fetchUpcomingSessions,
  initializeProgramStateSlice,
  savePlan,
  selectActiveProgram,
  setActivePlan,
  setIsHydrated,
  setSavedPlans,
  setUpcomingSessions,
} from '@/store/program';
import { setShowBodyweight } from '@/store/settings';
import { uuid } from '@liftlog/models/utils/uuid';
import { AsyncStream } from 'data-async-iterators';
import { Logger } from '@/services/logger';
import { activeProgramRecord, SyncedRecordId, toRecordIds } from '@liftlog/sync/db/device-sync-records';
import { programsSchema } from '@liftlog/database/schema';
import { toLocalDateJSON } from '@liftlog/models/storage/versions/latest';
import { programBlueprintMigrations } from '@liftlog/models/storage/versions/migrations';
import { LocalDate } from '@js-joda/core';
import { toRecord } from '@/utils/reduce';
import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { TaskAbortError } from '@reduxjs/toolkit';

const builtInProgramsStorageKey = 'hasSavedDefaultPlans2';
export function applyProgramEffects(addEffect: AddEffectFn) {
  addEffect(
    initializeProgramStateSlice,
    async (
      _,
      { getState, cancelActiveListeners, dispatch, extra: { keyValueStore, logger, db, tolgee }, throwIfCancelled },
    ) => {
      const start = performance.now();
      cancelActiveListeners();

      let activePlanId: string | undefined;
      const dbPrograms = await db.select().from(programsSchema);
      const programs = (
        dbPrograms.length ? dbPrograms : [getEmptyInitialProgram(tolgee.t('plan.first_plan_name.label'))]
      ).reduce(
        toRecord(
          (x) => x.id,
          (row) => {
            if (row.active) {
              activePlanId = row.id;
            }
            return ProgramBlueprint.fromJSON(programBlueprintMigrations.migrate(row.payload));
          },
        ),
        {},
      );
      dispatch(setSavedPlans(programs));

      if (!(await keyValueStore.getItem(builtInProgramsStorageKey))) {
        for (const [id, program] of Object.entries(BuiltInPrograms)) {
          if (id in getState().program.savedPrograms) {
            continue;
          }
          dispatch(savePlan({ programId: id, programBlueprint: program }));
        }
        persistPrograms(getState(), db, dispatch, logger, throwIfCancelled);
        await keyValueStore.setItem(builtInProgramsStorageKey, 'true');
      }
      if (!activePlanId || !getState().program.savedPrograms[activePlanId]) {
        activePlanId = Object.keys(getState().program.savedPrograms)[0]!;
      }

      dispatch(setActivePlan({ activePlanId }));

      dispatch(setIsHydrated(true));
      dispatch(fetchUpcomingSessions());
      const end = performance.now();
      logger.info(`initializeProgramStateSlice effect took ${(end - start).toFixed(2)} ms`);
    },
  );

  // Persist after changes
  addEffect(
    undefined,
    async (
      _,
      { dispatch, stateBeforeReduce, stateAfterReduce, extra: { db, logger }, throwIfCancelled, cancelActiveListeners },
    ) => {
      cancelActiveListeners();
      const start = performance.now();
      const shouldPersist =
        stateAfterReduce.program.isHydrated &&
        (stateAfterReduce.program.activePlanId !== stateBeforeReduce.program.activePlanId ||
          stateAfterReduce.program.savedPrograms !== stateBeforeReduce.program.savedPrograms);
      if (shouldPersist) {
        persistPrograms(stateAfterReduce, db, dispatch, logger, throwIfCancelled);
        const end = performance.now();
        logger.info(`Persist program state effect took ${(end - start).toFixed(2)} ms`);
      }
    },
  );

  addEffect(
    fetchUpcomingSessions,
    async (_, { signal, cancelActiveListeners, dispatch, getState, extra: { sessionService, logger } }) => {
      const start = performance.now();
      cancelActiveListeners();
      await yieldToEventLoop();

      const state = getState();
      if (!state.program.isHydrated || !state.storedSessions.isHydrated) {
        return;
      }
      const sessionBlueprints = selectActiveProgram(state).sessions;
      const numberOfUpcomingSessions = sessionBlueprints.length;

      if (signal.aborted) {
        return;
      }
      await yieldToEventLoop();

      const sessions = await AsyncStream.from(sessionService.getUpcomingSessions(sessionBlueprints))
        .takeWhile(() => !signal.aborted)
        .take(numberOfUpcomingSessions)
        .toArray();
      dispatch(setUpcomingSessions(RemoteData.success(sessions)));
      const end = performance.now();
      logger.info(`fetchUpcomingSessions effect took ${(end - start).toFixed(2)} ms`);
    },
  );

  // Upcoming sessions carry the last bodyweight only while it is tracked.
  addEffect(setShowBodyweight, (_, { dispatch }) => {
    dispatch(fetchUpcomingSessions());
  });
}
// Helper function to yield control back to the event loop
const yieldToEventLoop = () => new Promise((resolve) => setTimeout(resolve, 5));

function persistPrograms(
  stateAfterReduce: RootState,
  db: ExpoSQLiteDatabase,
  dispatch: AppDispatch,
  logger: Logger,
  throwIfCancelled: () => void,
) {
  try {
    const rows = Object.entries(stateAfterReduce.program.savedPrograms).map(([key, program]) => ({
      id: key,
      active: key === stateAfterReduce.program.activePlanId,
      payload: program.toJSON(),
    }));
    throwIfCancelled();
    commitSyncedChange(db, dispatch, (tx) => {
      const changedRecords = findChangedRecords(tx.select().from(programsSchema).all(), rows);
      tx.delete(programsSchema).run();
      if (rows.length) {
        tx.insert(programsSchema).values(rows).run();
      }
      return changedRecords;
    });
  } catch (e) {
    if (e instanceof TaskAbortError) {
      return;
    }
    logger.error('Failed to persist program state', e);
  }
}

type ProgramRow = typeof programsSchema.$inferSelect;

function findChangedRecords(before: ProgramRow[], after: ProgramRow[]): SyncedRecordId[] {
  const toPayloads = (rows: ProgramRow[]) => new Map(rows.map((x) => [x.id, JSON.stringify(x.payload)]));
  const payloadsBefore = toPayloads(before);
  const payloadsAfter = toPayloads(after);
  const changedIds = [...new Set([...payloadsBefore.keys(), ...payloadsAfter.keys()])].filter(
    (id) => payloadsBefore.get(id) !== payloadsAfter.get(id),
  );
  const activeId = after.find((x) => x.active)?.id;
  const isActiveChanged = activeId !== undefined && activeId !== before.find((x) => x.active)?.id;
  return [...toRecordIds('programs', changedIds), ...(isActiveChanged ? [activeProgramRecord] : [])];
}

function getEmptyInitialProgram(name: string): ProgramRow {
  return {
    id: uuid(),
    active: true,
    payload: {
      version: 3,
      lastEdited: toLocalDateJSON(LocalDate.now()),
      name,
      sessions: [],
    },
  };
}
