import { writeBackend, writeBackendAssignment } from '@liftlog/database/backends';
import { feedAccountRecord, readFeedAccount } from '@liftlog/sync/db/device-sync-records';
import { backendAssignmentsSchema, backendHeadersSchema, backendsSchema } from '@liftlog/database/schema';
import { Backend } from '@liftlog/models/backend';
import {
  clearBackendAssignment,
  initializeBackendsStateSlice,
  putBackend,
  removeBackend,
  setBackendAssignment,
  setBackendAssignments,
  setBackends,
  setBackendsHydrated,
} from '@/store/backends';
import { initializeAiPlannerStateSlice } from '@/store/ai-planner';
import { initializeDeviceSyncSlice } from '@/store/device-sync';
import { commitSyncedChange } from '@/store/device-sync/commit-synced-change';
import { initializeFeedStateSlice } from '@/store/feed';
import { AddEffectFn } from '@/store/store';
import { eq } from 'drizzle-orm';

export function applyBackendsEffects(addEffect: AddEffectFn) {
  addEffect(initializeBackendsStateSlice, async (_, { cancelActiveListeners, dispatch, extra: { db, logger } }) => {
    cancelActiveListeners();
    await logger.time('initializeBackends', async () => {
      const [backendRows, headerRows, assignmentRows] = await Promise.all([
        db.select().from(backendsSchema),
        db.select().from(backendHeadersSchema),
        db.select().from(backendAssignmentsSchema),
      ]);

      const backends: Backend[] = backendRows.map((row) => ({
        id: row.id,
        name: row.name,
        url: row.url,
        kind: row.kind,
        headers: headerRows.filter((header) => header.backendId === row.id).map(({ name, value }) => ({ name, value })),
      }));

      dispatch(setBackends(backends));
      dispatch(setBackendAssignments(Object.fromEntries(assignmentRows.map((row) => [row.feature, row.backendId]))));
      dispatch(setBackendsHydrated(true));
    });
    // Started here rather than alongside the other slices: none of them can reach the network before it
    // knows which backend it belongs to, and until this point `selectResolvedBackend` answers "not yet".
    dispatch(initializeFeedStateSlice());
    dispatch(initializeAiPlannerStateSlice());
    dispatch(initializeDeviceSyncSlice());
  });

  addEffect(putBackend, (action, { dispatch, stateAfterReduce, extra: { db } }) => {
    if (!stateAfterReduce.backends.isHydrated) {
      return;
    }
    commitSyncedChange(db, dispatch, (tx) => {
      writeBackend(tx, action.payload);
      const isFeedBackend = stateAfterReduce.backends.assignments.feed === action.payload.id;
      return isFeedBackend && readFeedAccount(tx) ? [feedAccountRecord] : [];
    });
  });

  addEffect(removeBackend, async (action, { stateAfterReduce, extra: { db } }) => {
    if (!stateAfterReduce.backends.isHydrated) {
      return;
    }
    db.transaction((tx) => {
      tx.delete(backendHeadersSchema).where(eq(backendHeadersSchema.backendId, action.payload)).run();
      tx.delete(backendsSchema).where(eq(backendsSchema.id, action.payload)).run();
      tx.delete(backendAssignmentsSchema).where(eq(backendAssignmentsSchema.backendId, action.payload)).run();
    });
  });

  addEffect(setBackendAssignment, async (action, { stateAfterReduce, extra: { db } }) => {
    if (!stateAfterReduce.backends.isHydrated) {
      return;
    }
    writeBackendAssignment(db, action.payload.feature, action.payload.backendId);
  });

  addEffect(clearBackendAssignment, async (action, { stateAfterReduce, extra: { db } }) => {
    if (!stateAfterReduce.backends.isHydrated) {
      return;
    }
    await db.delete(backendAssignmentsSchema).where(eq(backendAssignmentsSchema.feature, action.payload));
  });
}
