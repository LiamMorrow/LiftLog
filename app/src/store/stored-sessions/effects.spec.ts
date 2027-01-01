import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Weight } from '@liftlog/models/weight';
import { LocalDate, OffsetDateTime, ZoneOffset } from '@js-joda/core';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import type { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { openDatabaseAsync } from 'expo-sqlite';
import { eq } from 'drizzle-orm';
import { DatabaseMigrationService } from '@/services/database-migration-service';
import { applyStoredSessionsEffects } from '@/store/stored-sessions/effects';
import {
  autoFinishWorkout,
  deleteStoredSession,
  initializeStoredSessionsStateSlice,
  loadBuiltInExerciseCatalog,
  putStoredSession,
  setBuiltInExercises,
  setIsHydrated,
  sessionFinished,
  sessionsChanged,
  setActiveSessionId,
  closeSession,
  openSession,
  upsertExercises,
  upsertStoredSessions,
} from '@/store/stored-sessions';
import { addUnpublishedSessionId } from '@/store/feed';
import { setPreferredLanguage } from '@/store/settings';
import { setStatsIsDirty } from '@/store/stats';
import { createAddEffectTestBed } from '@/utils/__test__/add-effect-testbed';
import { exercisesSchema, sessionsSchema } from '@liftlog/database/schema';
import { readSession, setActiveSession, writeSession } from '@liftlog/database/sessions';
import { Session } from '@liftlog/models/session-models';
import { toJsonString } from '@liftlog/models/storage/versions/latest';
import type { RootState } from '@/store/store';
import {
  makeRecordedExercise,
  makeSession,
  makeWeightedBlueprint,
} from '@liftlog/models/session-models/__test__/helpers';

function sessionWithLastSetAt(time: OffsetDateTime) {
  const blueprint = makeWeightedBlueprint();
  return makeSession([blueprint], time.toLocalDate()).withExercise(
    0,
    makeRecordedExercise(blueprint, [10, undefined], undefined, () => time),
  );
}

async function createTestDb(): Promise<ExpoSQLiteDatabase> {
  const expoDb = await openDatabaseAsync(':memory:');
  const db = drizzle(expoDb);
  await new DatabaseMigrationService(
    db,
    { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), time: timeStub } as never,
    { importOldData: async () => {} },
  ).migrate();
  return db;
}

function makeKvStore(initial: Record<string, string> = {}) {
  const store: Record<string, string> = { ...initial };
  return {
    getItem: vi.fn().mockImplementation((key: string) => Promise.resolve(store[key] ?? null)),
    getItemBytes: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockImplementation((key: string, val: string) => {
      store[key] = val;
      return Promise.resolve();
    }),
    removeItem: vi.fn().mockImplementation((key: string) => {
      delete store[key];
      return Promise.resolve();
    }),
    raw: store,
  };
}

const timeStub = async (_: string, action: () => unknown) => action();

const logger = { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), time: timeStub };

describe('stored-sessions effects', () => {
  let db: ExpoSQLiteDatabase;

  beforeEach(async () => {
    db = await createTestDb();
  });

  function bed(options: { keyValueStore?: ReturnType<typeof makeKvStore>; state?: Partial<RootState> }) {
    const testBed = createAddEffectTestBed({
      initialState: {
        settings: { isHydrated: true, preferredLanguage: 'en', exportToHealthAggregator: false },
        storedSessions: { openSessions: {}, activeSessionId: undefined },
        ...options.state,
      },
      services: {
        db,
        logger,
        keyValueStore: options.keyValueStore ?? makeKvStore(),
        healthExportService: { canExport: () => false },
      },
    });
    applyStoredSessionsEffects(testBed.addEffect);
    return testBed;
  }

  describe('the active session in SQLite', () => {
    it('persists content without ever claiming the active flag', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const testBed = bed({
        state: { storedSessions: { openSessions: { [session.id]: session } } } as Partial<RootState>,
      });

      await testBed.dispatchHandled(putStoredSession(session));

      const [row] = await db.select().from(sessionsSchema).where(eq(sessionsSchema.id, session.id));
      expect(row).toBeDefined();
      expect(row!.active).toBe(false);
    });

    it('keeps exactly one row active as the workout changes', async () => {
      const first = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const second = Session.freeformSession(LocalDate.of(2026, 4, 11), undefined);
      const openSessions = { [first.id]: first, [second.id]: second };
      const testBed = bed({ state: { storedSessions: { openSessions } } as Partial<RootState> });

      await testBed.dispatchHandled(setActiveSessionId(first.id));
      await testBed.dispatchHandled(setActiveSessionId(second.id));

      const active = (await db.select().from(sessionsSchema)).filter((x) => x.active);
      expect(active.map((x) => x.id)).toEqual([second.id]);
    });

    it('inserts the row itself, so it does not depend on the content write landing first', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const testBed = bed({
        state: { storedSessions: { openSessions: { [session.id]: session } } } as Partial<RootState>,
      });

      await testBed.dispatchHandled(setActiveSessionId(session.id));

      const [row] = await db.select().from(sessionsSchema).where(eq(sessionsSchema.id, session.id));
      expect(row?.active).toBe(true);
    });

    it('clears the flag when the workout ends', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const testBed = bed({
        state: { storedSessions: { openSessions: { [session.id]: session } } } as Partial<RootState>,
      });
      await testBed.dispatchHandled(setActiveSessionId(session.id));

      await testBed.dispatchHandled(setActiveSessionId(undefined));

      expect((await db.select().from(sessionsSchema)).filter((x) => x.active)).toHaveLength(0);
    });

    it('announces that finished sessions changed once a deleted session is gone', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const testBed = bed({
        state: { storedSessions: { openSessions: { [session.id]: session } } } as Partial<RootState>,
      });
      await testBed.dispatchHandled(putStoredSession(session));

      await testBed.dispatchHandled(deleteStoredSession(session.id));

      expect(testBed.dispatchedActions.map((x) => x.type)).toContain(sessionsChanged.type);
      expect(readSession(db, session.id)).toBeUndefined();
    });

    it('restored backups land inactive', async () => {
      const restored = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const testBed = bed({});

      await testBed.dispatchHandled(upsertStoredSessions([restored]));

      const [row] = await db.select().from(sessionsSchema).where(eq(sessionsSchema.id, restored.id));
      expect(row?.active).toBe(false);
    });

    it('restoring a backup leaves a workout in progress on this device alone', async () => {
      const active = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const testBed = bed({
        state: { storedSessions: { openSessions: { [active.id]: active } } } as Partial<RootState>,
      });
      await testBed.dispatchHandled(setActiveSessionId(active.id));

      await testBed.dispatchHandled(upsertStoredSessions([active]));

      const [row] = await db.select().from(sessionsSchema).where(eq(sessionsSchema.id, active.id));
      expect(row?.active).toBe(true);
    });
  });

  it('persists restored exercises', async () => {
    const exercise = {
      name: 'Custom exercise',
      force: null,
      level: '',
      mechanic: null,
      equipment: null,
      muscles: [],
      instructions: '',
      category: '',
    };
    const testBed = bed({});

    await testBed.dispatchHandled(upsertExercises({ custom: exercise }));

    const [row] = await db.select().from(exercisesSchema).where(eq(exercisesSchema.id, 'custom'));
    expect(row?.payload).toEqual(exercise);
  });

  describe('sessionFinished', () => {
    it('queues the session for the feed, clears the active pointer and marks stats dirty', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const testBed = bed({
        state: {
          storedSessions: { openSessions: { [session.id]: session }, activeSessionId: session.id },
        } as Partial<RootState>,
      });

      await testBed.dispatchHandled(sessionFinished(session.id));

      expect(testBed.getDispatchedAction(addUnpublishedSessionId).payload).toBe(session.id);
      expect(testBed.getDispatchedAction(setStatsIsDirty).payload).toBe(true);
      expect(testBed.getDispatchedAction(setActiveSessionId).payload).toBeUndefined();
    });

    it('writes the session, announces that finished sessions changed, and closes it', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const testBed = bed({
        state: { storedSessions: { openSessions: { [session.id]: session } } } as Partial<RootState>,
      });

      await testBed.dispatchHandled(sessionFinished(session.id));

      expect(testBed.dispatchedActions.map((x) => x.type)).toContain(sessionsChanged.type);
      expect(testBed.getDispatchedAction(closeSession).payload).toBe(session.id);
      expect(readSession(db, session.id)?.id).toBe(session.id);
    });

    it('leaves the active pointer alone when finishing some other session', async () => {
      const active = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const edited = Session.freeformSession(LocalDate.of(2026, 3, 1), undefined);
      const testBed = bed({
        state: {
          storedSessions: {
            openSessions: { [active.id]: active, [edited.id]: edited },
            activeSessionId: active.id,
          },
        } as Partial<RootState>,
      });

      await testBed.dispatchHandled(sessionFinished(edited.id));

      testBed.expectNotDispatched(setActiveSessionId);
    });

    it('stamps when the workout in progress was finished', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const testBed = bed({
        state: {
          storedSessions: { openSessions: { [session.id]: session }, activeSessionId: session.id },
        } as Partial<RootState>,
      });

      await testBed.dispatchHandled(sessionFinished(session.id));

      expect(readSession(db, session.id)?.finishedAt).toBeDefined();
    });

    it('keeps the first finish time when the workout in progress is finished again', async () => {
      const finishedAt = OffsetDateTime.of(2026, 4, 10, 9, 0, 0, 0, ZoneOffset.UTC);
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined).with({ finishedAt });
      const testBed = bed({
        state: {
          storedSessions: { openSessions: { [session.id]: session }, activeSessionId: session.id },
        } as Partial<RootState>,
      });

      await testBed.dispatchHandled(sessionFinished(session.id));

      expect(readSession(db, session.id)?.finishedAt?.isEqual(finishedAt)).toBe(true);
    });

    it('does not stamp a past session finished from History', async () => {
      const edited = Session.freeformSession(LocalDate.of(2026, 3, 1), undefined);
      const testBed = bed({
        state: { storedSessions: { openSessions: { [edited.id]: edited } } } as Partial<RootState>,
      });

      await testBed.dispatchHandled(sessionFinished(edited.id));

      expect(readSession(db, edited.id)?.finishedAt).toBeUndefined();
    });

    it('exports to the health aggregator exactly once, not once per recorded set', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const exportWorkout = vi.fn();
      const testBed = createAddEffectTestBed({
        initialState: {
          settings: { isHydrated: true, exportToHealthAggregator: true },
          storedSessions: { openSessions: { [session.id]: session }, activeSessionId: session.id },
        },
        services: {
          db,
          logger,
          keyValueStore: makeKvStore(),
          healthExportService: { canExport: () => true, exportWorkout },
        },
      });
      applyStoredSessionsEffects(testBed.addEffect);

      await testBed.dispatchHandled(putStoredSession(session));
      await testBed.dispatchHandled(putStoredSession(session));
      expect(exportWorkout).not.toHaveBeenCalled();

      await testBed.dispatchHandled(sessionFinished(session.id));
      expect(exportWorkout).toHaveBeenCalledTimes(1);
    });

    it.each([true, false])(
      'exports bodyweight only when it is tracked (showBodyweight: %s)',
      async (showBodyweight) => {
        const bodyweight = new Weight(80, 'kilograms');
        const session = Session.freeformSession(LocalDate.of(2026, 4, 10), bodyweight);
        const exportWorkout = vi.fn<(workout: Session) => void>();
        const testBed = createAddEffectTestBed({
          initialState: {
            settings: { isHydrated: true, exportToHealthAggregator: true, showBodyweight },
            storedSessions: { openSessions: { [session.id]: session }, activeSessionId: session.id },
          },
          services: {
            db,
            logger,
            keyValueStore: makeKvStore(),
            healthExportService: { canExport: () => true, exportWorkout },
          },
        });
        applyStoredSessionsEffects(testBed.addEffect);

        await testBed.dispatchHandled(sessionFinished(session.id));

        expect(exportWorkout.mock.calls[0]![0].bodyweight).toEqual(showBodyweight ? bodyweight : undefined);
      },
    );
  });

  describe('migrating off CurrentSessionStateV1', () => {
    it('lifts a v3 in-progress workout into the table and marks it active', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const keyValueStore = makeKvStore({
        'CurrentSessionStateV1-Version': '3',
        CurrentSessionStateV1: toJsonString(session.toJSON()),
      });
      const testBed = bed({ keyValueStore });

      await testBed.dispatchHandled(initializeStoredSessionsStateSlice());

      expect(testBed.getDispatchedAction(putStoredSession).payload.id).toBe(session.id);
      expect(testBed.getDispatchedAction(setActiveSessionId).payload).toBe(session.id);
    });

    it('removes the legacy keys so it runs at most once', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const keyValueStore = makeKvStore({
        'CurrentSessionStateV1-Version': '3',
        CurrentSessionStateV1: toJsonString(session.toJSON()),
      });
      const testBed = bed({ keyValueStore });

      await testBed.dispatchHandled(initializeStoredSessionsStateSlice());

      expect(keyValueStore.raw.CurrentSessionStateV1).toBeUndefined();
      expect(keyValueStore.raw['CurrentSessionStateV1-Version']).toBeUndefined();
    });

    it('does nothing on a fresh install, where neither key exists', async () => {
      const keyValueStore = makeKvStore();
      const testBed = bed({ keyValueStore });

      await testBed.dispatchHandled(initializeStoredSessionsStateSlice());

      testBed.expectNotDispatched(putStoredSession);
      testBed.expectNotDispatched(setActiveSessionId);
    });

    it('restores only the active session from the table on a later launch', async () => {
      const session = Session.freeformSession(LocalDate.of(2026, 4, 10), undefined);
      const finished = Session.freeformSession(LocalDate.of(2026, 4, 9), undefined);
      db.transaction((tx) => {
        writeSession(tx, finished);
        setActiveSession(tx, session);
      });
      const testBed = bed({});

      await testBed.dispatchHandled(initializeStoredSessionsStateSlice());

      expect(testBed.getDispatchedAction(openSession).payload.id).toBe(session.id);
      expect(testBed.dispatchedActions.filter((x) => openSession.match(x))).toHaveLength(1);
      expect(testBed.getDispatchedAction(setActiveSessionId).payload).toBe(session.id);
    });
  });

  describe('auto-finishing a workout left running', () => {
    it('finishes it at its last set on launch instead of resuming it', async () => {
      const lastSetAt = OffsetDateTime.now().minusHours(4).withNano(0);
      const session = sessionWithLastSetAt(lastSetAt);
      db.transaction((tx) => setActiveSession(tx, session));
      const testBed = bed({});

      await testBed.dispatchHandled(initializeStoredSessionsStateSlice());

      testBed.expectNotDispatched(setActiveSessionId);
      expect(testBed.getDispatchedAction(sessionFinished).payload).toBe(session.id);
      expect(testBed.getDispatchedAction(openSession).payload.finishedAt?.isEqual(lastSetAt)).toBe(true);
      const [row] = await db.select().from(sessionsSchema).where(eq(sessionsSchema.id, session.id));
      expect(row?.active).toBe(false);
      expect(readSession(db, session.id)?.finishedAt?.isEqual(lastSetAt)).toBe(true);
    });

    it('resumes it on launch when it is not yet due', async () => {
      const session = sessionWithLastSetAt(OffsetDateTime.now().minusHours(1));
      db.transaction((tx) => setActiveSession(tx, session));
      const testBed = bed({});

      await testBed.dispatchHandled(initializeStoredSessionsStateSlice());

      expect(testBed.getDispatchedAction(setActiveSessionId).payload).toBe(session.id);
      testBed.expectNotDispatched(sessionFinished);
    });

    it('stamps the last set as the finish time when the user finishes it late', async () => {
      const lastSetAt = OffsetDateTime.now().minusHours(14).withNano(0);
      const session = sessionWithLastSetAt(lastSetAt);
      const testBed = bed({
        state: {
          storedSessions: { openSessions: { [session.id]: session }, activeSessionId: session.id },
        } as Partial<RootState>,
      });

      await testBed.dispatchHandled(sessionFinished(session.id));

      expect(readSession(db, session.id)?.finishedAt?.isEqual(lastSetAt)).toBe(true);
    });

    it('finishes the workout in progress once it is due', async () => {
      const session = sessionWithLastSetAt(OffsetDateTime.now().minusHours(4));
      const testBed = bed({
        state: {
          storedSessions: { openSessions: { [session.id]: session }, activeSessionId: session.id },
        } as Partial<RootState>,
      });

      await testBed.dispatchHandled(autoFinishWorkout());

      expect(testBed.getDispatchedAction(sessionFinished).payload).toBe(session.id);
    });

    it('leaves the workout in progress alone before it is due', async () => {
      const session = sessionWithLastSetAt(OffsetDateTime.now().minusHours(1));
      const testBed = bed({
        state: {
          storedSessions: { openSessions: { [session.id]: session }, activeSessionId: session.id },
        } as Partial<RootState>,
      });

      await testBed.dispatchHandled(autoFinishWorkout());

      testBed.expectNotDispatched(sessionFinished);
    });
  });

  describe('the built-in exercise catalog', () => {
    it('loads after hydration rather than holding it up', async () => {
      const testBed = bed({});

      await testBed.dispatchHandled(initializeStoredSessionsStateSlice());

      const types = testBed.dispatchedActions.map((x) => x.type);
      expect(types.indexOf(loadBuiltInExerciseCatalog.type)).toBeGreaterThan(types.indexOf(setIsHydrated.type));
      testBed.expectNotDispatched(setBuiltInExercises);
    });

    it('resolves the catalog for the preferred language', async () => {
      const testBed = bed({});

      await testBed.dispatchHandled(loadBuiltInExerciseCatalog());

      expect(Object.keys(testBed.getDispatchedAction(setBuiltInExercises).payload).length).toBeGreaterThan(0);
    });

    it('reloads when the language changes after hydration', async () => {
      const testBed = bed({ state: { storedSessions: { isHydrated: true } } as Partial<RootState> });

      await testBed.dispatchHandled(setPreferredLanguage('de'));

      testBed.getDispatchedAction(loadBuiltInExerciseCatalog);
    });

    it('leaves the startup load to hydration when the language changes before it', async () => {
      const testBed = bed({ state: { storedSessions: { isHydrated: false } } as Partial<RootState> });

      await testBed.dispatchHandled(setPreferredLanguage('de'));

      testBed.expectNotDispatched(loadBuiltInExerciseCatalog);
    });
  });
});
