import { writeBackendAssignment } from '@liftlog/database/backends';
import { readDeviceSync } from '@liftlog/sync/db/device-sync';
import { endSyncedWorkout, readFeedAccount, toRecordIds } from '@liftlog/sync/db/device-sync-records';
import { upsert } from '@liftlog/database/helpers';
import { readActiveProgramId, readPrograms, setActiveProgram, writeProgram } from '@liftlog/database/programs';
import {
  deviceSyncInboxQueueSchema,
  deviceSyncReceiversSchema,
  deviceSyncRecordsSchema,
  exercisesSchema,
  feedIdentitySchema,
} from '@liftlog/database/schema';
import {
  deleteSession,
  readSession,
  readSessions,
  readSessionsBetween,
  setActiveSession,
  writeSession,
} from '@liftlog/database/sessions';
import { ProgramBlueprint, WeightedExerciseBlueprint } from '@liftlog/models/blueprint-models';
import {
  CreateDeviceSyncDeviceRequest,
  DeviceSyncMessageResponse,
  GetDeviceSyncMessagesRequest,
  GetDeviceSyncMessagesResponse,
  PutDeviceSyncMessageRequest,
} from '@liftlog/models/device-sync-api-models';
import { builtInBackendId } from '@liftlog/models/backend';
import { ExerciseDescriptor, toExerciseDescriptorJSON } from '@liftlog/models/exercise-models';
import { FeedIdentity } from '@liftlog/models/feed-models';
import { EmptySession, RecordedWeightedExercise, Session } from '@liftlog/models/session-models';
import { ApiErrorType, ApiResult } from '@liftlog/sync/api/api-error';
import { DeviceSyncEncryptionService } from '@liftlog/sync/device-sync-encryption-service';
import { EncryptionService } from '@liftlog/sync/encryption-service';
import { backendsReducer } from '@/store/backends';
import {
  cancelPairing,
  confirmPairingConnection,
  deleteReplacedFeedAccount,
  deviceSyncReceiverGone,
  deviceSyncReducer,
  fetchDeviceSyncInbox,
  flushDeviceSyncOutbox,
  leaveWorkout,
  rejoinWorkout,
  removeDevice,
  selectPairingUrl,
  sendPairInvite,
  showPairingCode,
  stopSyncingThisDevice,
} from '@/store/device-sync';
import { commitSyncedChange } from '@/store/device-sync/commit-synced-change';
import { applyDeviceSyncEffects } from '@/store/device-sync/effects';
import { feedReducer } from '@/store/feed';
import programReducer from '@/store/program';
import type { AppDispatch } from '@/store/store';
import {
  openSession,
  selectActiveSession,
  selectActiveSessionId,
  sessionFinished,
  setActiveSessionId,
  storedSessionsReducer,
} from '@/store/stored-sessions';
import { createAddEffectTestBed } from '@/utils/__test__/add-effect-testbed';
import { createTestDb } from '@/utils/__test__/test-db';
import { fromPairingUrlFragment } from '@liftlog/sync/pairing-link';
import { LocalDate, OffsetDateTime } from '@js-joda/core';
import { combineReducers } from '@reduxjs/toolkit';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeServer {
  private readonly devices = new Map<string, { inboxToken: string; inbox: DeviceSyncMessageResponse[] }>();
  private nextId = 1;

  async createDeviceAsync({ inboxToken }: CreateDeviceSyncDeviceRequest) {
    const deviceId = `device-${this.nextId++}`;
    this.devices.set(deviceId, { inboxToken, inbox: [] });
    return ApiResult.success({ deviceId, secret: 'secret' });
  }

  async deleteDeviceAsync({ deviceId }: { deviceId: string }) {
    this.devices.delete(deviceId);
    return ApiResult.success();
  }

  async putMessageAsync({ toDeviceId, inboxToken, encryptedMessage }: PutDeviceSyncMessageRequest) {
    const device = this.devices.get(toDeviceId);
    if (device?.inboxToken !== inboxToken) {
      const type = device ? ApiErrorType.Unauthorized : ApiErrorType.NotFound;
      return ApiResult.fromError<void>({ type, message: '', exception: undefined });
    }
    device.inbox.push({ id: this.nextId++, encryptedMessage });
    return ApiResult.success();
  }

  async getMessagesAsync({ deviceId, inboxToken }: GetDeviceSyncMessagesRequest) {
    const device = this.devices.get(deviceId);
    if (!device) {
      return ApiResult.fromError<GetDeviceSyncMessagesResponse>({
        type: ApiErrorType.NotFound,
        message: '',
        exception: undefined,
      });
    }
    device.inboxToken = inboxToken;
    return ApiResult.success({ messages: [...device.inbox], isLastPage: true });
  }

  async ackMessagesAsync({ deviceId, ids }: { deviceId: string; ids: number[] }) {
    const device = this.devices.get(deviceId)!;
    device.inbox = device.inbox.filter((x) => !ids.includes(x.id));
    return ApiResult.success();
  }

  hasDevice(deviceId: string) {
    return this.devices.has(deviceId);
  }
}

async function createDevice(server: FakeServer, { isLiveSyncOn = false } = {}) {
  const db = await createTestDb();
  const encryptionService = new EncryptionService();
  const feedApiService = { deleteUserAsync: vi.fn().mockResolvedValue(ApiResult.success()) };
  const testBed = createAddEffectTestBed({
    initialState: {
      settings: { liveSyncEnabled: isLiveSyncOn },
      deviceSync: { isHydrated: true },
      feed: { isHydrated: true },
      program: { isHydrated: true },
      storedSessions: { isHydrated: true },
      backends: { isHydrated: true, assignments: { deviceSync: builtInBackendId } },
    },
    reducer: combineReducers({
      deviceSync: deviceSyncReducer,
      backends: backendsReducer,
      feed: feedReducer,
      program: programReducer,
      storedSessions: storedSessionsReducer,
      settings: (state: object = {}) => state,
    }),
    services: {
      db,
      encryptionService,
      feedApiService,
      deviceSyncApiService: server,
      deviceSyncEncryptionService: new DeviceSyncEncryptionService(encryptionService),
      deviceSyncHubService: { sync: vi.fn() },
      tolgee: { t: (key: string) => key },
    },
  });
  applyDeviceSyncEffects(testBed.addEffect);
  return { ...testBed, db, encryptionService, feedApiService, getDeviceSync: () => testBed.getState().deviceSync };
}

type Device = Awaited<ReturnType<typeof createDevice>>;

async function writeFeedAccount({ db, encryptionService }: Device, id: string) {
  const [aesKey, rsaKeyPair] = await Promise.all([
    encryptionService.generateAesKey(),
    encryptionService.generateRsaKeys(),
  ]);
  const identity = new FeedIdentity(id, 'lookup', aesKey, rsaKeyPair, `${id}-password`, id, false, false, true);
  upsert(db, feedIdentitySchema, [{ id: 0, payload: identity.toJSON() }]);
  writeBackendAssignment(db, 'feed', builtInBackendId);
}

async function pair(originalDevice: Device, newDevice: Device, devices: Device[]) {
  await newDevice.dispatchHandled(showPairingCode({ deviceName: 'New device', keepsWorkouts: false }));
  const link = fromPairingUrlFragment(selectPairingUrl(newDevice.getState())!.split('#')[1])!;
  await originalDevice.dispatchHandled(sendPairInvite({ link, deviceName: 'Phone' }));
  await exchangeMessages(devices);
  await newDevice.dispatchHandled(confirmPairingConnection());
  await exchangeMessages(devices);
}

async function exchangeMessages(devices: Device[]) {
  for (let round = 0; round < 3; round++) {
    for (const device of devices) {
      await device.dispatchHandled(fetchDeviceSyncInbox());
      await device.dispatchHandled(flushDeviceSyncOutbox());
    }
  }
}

describe('pairing', () => {
  let server: FakeServer;
  let alice: Awaited<ReturnType<typeof createDevice>>;
  let bob: Awaited<ReturnType<typeof createDevice>>;

  beforeEach(async () => {
    server = new FakeServer();
    alice = await createDevice(server);
    bob = await createDevice(server);
  });

  async function scanCode({ keepsWorkouts = false } = {}) {
    await bob.dispatchHandled(showPairingCode({ deviceName: 'Tablet', keepsWorkouts }));
    const link = fromPairingUrlFragment(selectPairingUrl(bob.getState())!.split('#')[1])!;
    await alice.dispatchHandled(sendPairInvite({ link, deviceName: 'Phone' }));
    return link;
  }

  it('gives each device the name and key of the other', async () => {
    await scanCode();
    await bob.dispatchHandled(fetchDeviceSyncInbox());
    await bob.dispatchHandled(flushDeviceSyncOutbox());
    await alice.dispatchHandled(fetchDeviceSyncInbox());
    await bob.dispatchHandled(confirmPairingConnection());

    const aliceIdentity = alice.getDeviceSync().identity!;
    const bobIdentity = bob.getDeviceSync().identity!;
    expect(alice.getDeviceSync().receivers).toMatchObject({
      [bobIdentity.deviceSyncId]: { name: 'Tablet', aesKey: bobIdentity.decryptionKey },
    });
    expect(bob.getDeviceSync().receivers).toMatchObject({
      [aliceIdentity.deviceSyncId]: { name: 'Phone', aesKey: aliceIdentity.decryptionKey },
    });
    expect(readDeviceSync(alice.db)?.pairingState).toEqual({
      type: 'sending-initial-sync',
      receiverDeviceSyncId: bobIdentity.deviceSyncId,
      syncsFeed: true,
      isConnected: true,
    });
    expect(readDeviceSync(bob.db)?.pairingState).toEqual({
      type: 'receiving-initial-sync',
      senderDeviceSyncId: aliceIdentity.deviceSyncId,
      isConnectionConfirmed: true,
      keepsWorkouts: false,
    });
  });

  async function connect() {
    await scanCode();
    await bob.dispatchHandled(fetchDeviceSyncInbox());
    await bob.dispatchHandled(flushDeviceSyncOutbox());
    await alice.dispatchHandled(fetchDeviceSyncInbox());
  }

  it('replaces the data on the new device once the user has confirmed the connection', async () => {
    const planTooBigForOneMessage = new ProgramBlueprint('Long plan '.repeat(30_000), [], LocalDate.of(2026, 12, 26));
    alice.db.transaction((tx) => {
      for (let i = 0; i < 120; i++) {
        writeSession(tx, EmptySession.with({ id: `alice-${i}` }));
      }
      writeProgram(tx, 'alice-plan', planTooBigForOneMessage);
      setActiveProgram(tx, 'alice-plan');
    });
    bob.db.transaction((tx) => {
      writeSession(tx, EmptySession.with({ id: 'bob-session' }));
      writeProgram(tx, 'bob-plan', new ProgramBlueprint('Bob', [], LocalDate.of(2026, 12, 26)));
    });
    await writeFeedAccount(alice, 'alice-feed');
    await writeFeedAccount(bob, 'bob-feed');

    await connect();
    await alice.dispatchHandled(flushDeviceSyncOutbox());
    await bob.dispatchHandled(fetchDeviceSyncInbox());
    expect(alice.getDeviceSync()).toMatchObject({
      pairingProgress: 1,
      pairingState: { type: 'sending-initial-sync', isSent: true },
    });
    expect(bob.getDeviceSync().pairingProgress).toBe(1);
    expect(readSessions(bob.db).sessions.map((x) => x.id)).toEqual(['bob-session']);

    await bob.dispatchHandled(confirmPairingConnection());
    await bob.dispatchHandled(fetchDeviceSyncInbox());
    expect(bob.getDeviceSync().pairingState).toEqual({ type: 'not-pairing' });
    expect(
      readSessions(bob.db)
        .sessions.map((x) => x.id)
        .sort(),
    ).toEqual(
      readSessions(alice.db)
        .sessions.map((x) => x.id)
        .sort(),
    );
    expect(readPrograms(bob.db)).toEqual({ 'alice-plan': planTooBigForOneMessage });
    expect(readActiveProgramId(bob.db)).toBe('alice-plan');
    expect(readFeedAccount(bob.db)?.identity.id).toBe('alice-feed');

    await bob.dispatchHandled(flushDeviceSyncOutbox());
    await alice.dispatchHandled(fetchDeviceSyncInbox());
    expect(alice.getDeviceSync().pairingState).toEqual({ type: 'not-pairing' });

    await bob.dispatchHandled(deleteReplacedFeedAccount());
    expect(bob.feedApiService.deleteUserAsync).toHaveBeenCalledWith(
      { id: 'bob-feed', password: 'bob-feed-password' },
      expect.anything(),
    );
  });

  it('adds the workouts of the new device, and uses the original device for a workout on both', async () => {
    const [aliceDate, bobDate] = [LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 2)];
    alice.db.transaction((tx) => {
      writeSession(tx, EmptySession.with({ id: 'on-both', date: aliceDate }));
      writeSession(tx, EmptySession.with({ id: 'only-on-alice', date: aliceDate }));
    });
    bob.db.transaction((tx) => {
      writeSession(tx, EmptySession.with({ id: 'on-both', date: bobDate }));
      writeSession(tx, EmptySession.with({ id: 'only-on-bob', date: bobDate }));
      writeProgram(tx, 'bob-plan', new ProgramBlueprint('Bob', [], bobDate));
      setActiveSession(tx, EmptySession.with({ id: 'not-started' }));
    });

    await scanCode({ keepsWorkouts: true });
    await exchangeMessages([bob, alice]);
    await bob.dispatchHandled(confirmPairingConnection());
    await exchangeMessages([bob, alice]);

    for (const { db } of [alice, bob]) {
      const dates = Object.fromEntries(readSessions(db).sessions.map((x) => [x.id, x.date]));
      expect(dates).toEqual({ 'on-both': aliceDate, 'only-on-alice': aliceDate, 'only-on-bob': bobDate });
      expect(readPrograms(db)).toEqual({});
    }
  });

  it('adds the custom exercises that the kept workouts use, unless the original device has the name', async () => {
    const exercise = (name: string, muscle: string): ExerciseDescriptor => ({
      name,
      force: null,
      level: '',
      mechanic: null,
      equipment: null,
      muscles: [muscle],
      instructions: '',
      category: '',
    });
    const writeExercises = ({ db }: Device, exercises: Record<string, ExerciseDescriptor>) => {
      const rows = Object.entries(exercises).map(([id, x]) => ({ id, payload: toExerciseDescriptorJSON(x) }));
      upsert(db, exercisesSchema, rows);
    };
    writeExercises(alice, { 'alice-row': exercise('Garage row', 'back') });
    writeExercises(bob, {
      'bob-row': exercise('Garage row', 'biceps'),
      'bob-press': exercise('Garage press', 'chest'),
      unused: exercise('Unused', 'calves'),
    });
    const recordedExercises = ['Garage row', 'Garage press'].map((name) =>
      RecordedWeightedExercise.empty(WeightedExerciseBlueprint.empty().with({ name }), 'kilograms'),
    );
    writeSession(bob.db, EmptySession.with({ id: 'only-on-bob', recordedExercises }));

    await scanCode({ keepsWorkouts: true });
    await exchangeMessages([bob, alice]);
    await bob.dispatchHandled(confirmPairingConnection());
    await exchangeMessages([bob, alice]);

    for (const { db, getState } of [alice, bob]) {
      const rows = db.select({ id: exercisesSchema.id }).from(exercisesSchema).all();
      expect(rows.map((x) => x.id).sort()).toEqual(['alice-row', 'bob-press']);
      expect(getState().storedSessions.savedExercises).toMatchObject({ 'bob-press': { muscles: ['chest'] } });
    }
  });

  it('stops pairing on the original device when the new device cancels', async () => {
    await connect();
    await bob.dispatchHandled(cancelPairing());

    await alice.dispatchHandled(flushDeviceSyncOutbox());
    await alice.dispatchHandled(alice.getDispatchedAction(deviceSyncReceiverGone));

    expect(alice.getDeviceSync()).toMatchObject({
      pairingError: 'cancelled-by-other-device',
      pairingState: { type: 'not-pairing' },
      receivers: {},
    });
  });

  it('tells the original device when the new device cancels after everything was sent', async () => {
    await connect();
    await alice.dispatchHandled(flushDeviceSyncOutbox());
    await bob.dispatchHandled(cancelPairing());

    await alice.dispatchHandled(fetchDeviceSyncInbox());
    await alice.dispatchHandled(alice.getDispatchedAction(deviceSyncReceiverGone));

    expect(alice.getDeviceSync()).toMatchObject({
      pairingError: 'cancelled-by-other-device',
      pairingState: { type: 'not-pairing' },
      receivers: {},
    });
  });

  it('only lets one device use a pairing link', async () => {
    const link = await scanCode();
    await bob.dispatchHandled(fetchDeviceSyncInbox());
    const carol = await createDevice(server);

    await carol.dispatchHandled(sendPairInvite({ link, deviceName: 'Old phone' }));

    expect(carol.getDeviceSync()).toMatchObject({ pairingError: 'link-expired', identity: undefined });
    expect(readDeviceSync(carol.db)).toBeUndefined();
  });

  it('tells the new device when the original device cancels', async () => {
    await scanCode();
    const aliceId = alice.getDeviceSync().identity!.deviceSyncId;
    const bobId = bob.getDeviceSync().identity!.deviceSyncId;
    await bob.dispatchHandled(fetchDeviceSyncInbox());

    await alice.dispatchHandled(cancelPairing());
    await bob.dispatchHandled(flushDeviceSyncOutbox());
    await bob.dispatchHandled(bob.getDispatchedAction(deviceSyncReceiverGone));

    expect(server.hasDevice(aliceId)).toBe(false);
    expect(server.hasDevice(bobId)).toBe(false);
    expect(bob.getDeviceSync()).toMatchObject({
      pairingError: 'cancelled-by-other-device',
      pairingState: { type: 'not-pairing' },
      identity: undefined,
    });
  });
});

describe('syncing changes', () => {
  const start = new Date('2026-12-26T10:00:00Z');
  let server: FakeServer;
  let alice: Device;
  let bob: Device;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    server = new FakeServer();
    alice = await createDevice(server);
    bob = await createDevice(server);
    await pair(alice, bob, [alice, bob]);
  });

  afterEach(() => vi.useRealTimers());

  function saveSession({ db, dispatch }: Device, id: string, date: LocalDate) {
    commitSyncedChange(db, dispatch as AppDispatch, (tx) => {
      writeSession(tx, EmptySession.with({ id, date }));
      return toRecordIds('sessions', [id]);
    });
  }

  it('sends new, changed and deleted sessions to the other device', async () => {
    saveSession(alice, 'kept', LocalDate.of(2026, 12, 1));
    saveSession(alice, 'deleted', LocalDate.of(2026, 12, 2));
    await exchangeMessages([alice, bob]);
    expect(readSession(bob.db, 'deleted')).toBeDefined();

    saveSession(bob, 'kept', LocalDate.of(2026, 12, 3));
    commitSyncedChange(alice.db, alice.dispatch as AppDispatch, (tx) => {
      deleteSession(tx, 'deleted');
      return toRecordIds('sessions', ['deleted']);
    });
    await exchangeMessages([alice, bob]);

    for (const { db } of [alice, bob]) {
      expect(readSession(db, 'kept')?.date).toEqual(LocalDate.of(2026, 12, 3));
      expect(readSession(db, 'deleted')).toBeUndefined();
    }
  });

  it('keeps the latest change when both devices change the same session', async () => {
    saveSession(alice, 'session', LocalDate.of(2026, 12, 1));
    await exchangeMessages([alice, bob]);

    vi.setSystemTime(start.getTime() + 60_000);
    saveSession(bob, 'session', LocalDate.of(2026, 12, 2));
    vi.setSystemTime(start.getTime() + 120_000);
    saveSession(alice, 'session', LocalDate.of(2026, 12, 3));
    await exchangeMessages([alice, bob]);

    expect(readSession(alice.db, 'session')?.date).toEqual(LocalDate.of(2026, 12, 3));
    expect(readSession(bob.db, 'session')?.date).toEqual(LocalDate.of(2026, 12, 3));
  });

  it('removes the feed account from a removed device, and keeps its workouts', async () => {
    saveSession(alice, 'session', LocalDate.of(2026, 12, 1));
    await exchangeMessages([alice, bob]);
    await writeFeedAccount(alice, 'shared-feed');
    await writeFeedAccount(bob, 'shared-feed');

    await alice.dispatchHandled(removeDevice({ deviceSyncId: bob.getDeviceSync().identity!.deviceSyncId }));
    await exchangeMessages([alice, bob]);

    expect(bob.getDeviceSync()).toMatchObject({ identity: undefined, pairingError: 'removed-by-other-device' });
    expect(readFeedAccount(bob.db)).toBeUndefined();
    expect(readSession(bob.db, 'session')).toBeDefined();
    expect(alice.getDeviceSync().identity).toBeUndefined();
    expect(readFeedAccount(alice.db)?.identity.id).toBe('shared-feed');
  });

  it('keeps syncing with new keys on the devices that remain', async () => {
    const carol = await createDevice(server);
    await pair(alice, carol, [alice, bob, carol]);
    const bobId = bob.getDeviceSync().identity!.deviceSyncId;
    const previousCarolKey = carol.getDeviceSync().identity!.decryptionKey;
    expect(carol.getDeviceSync().receivers[bobId]).toBeDefined();

    await alice.dispatchHandled(removeDevice({ deviceSyncId: bobId }));
    await exchangeMessages([alice, bob, carol]);
    saveSession(carol, 'session', LocalDate.of(2026, 12, 1));
    await exchangeMessages([alice, bob, carol]);

    const carolIdentity = carol.getDeviceSync().identity!;
    expect(carolIdentity.decryptionKey).not.toEqual(previousCarolKey);
    expect(alice.getDeviceSync().receivers).toMatchObject({
      [carolIdentity.deviceSyncId]: { aesKey: carolIdentity.decryptionKey },
    });
    expect(carol.getDeviceSync().receivers[bobId]).toBeUndefined();
    expect(readSession(alice.db, 'session')).toBeDefined();
    expect(readSession(bob.db, 'session')).toBeUndefined();
  });

  describe('when the server has deleted a device', () => {
    async function expire(device: Device, devicesToTell: Device[]) {
      const { deviceSyncId } = device.getDeviceSync().identity!;
      await server.deleteDeviceAsync({ deviceId: deviceSyncId });
      for (const { dispatchHandled } of devicesToTell) {
        await dispatchHandled(deviceSyncReceiverGone({ deviceSyncId }));
      }
    }

    it('sends its last changes to devices that have forgotten it, and stops syncing', async () => {
      const carol = await createDevice(server);
      await pair(alice, carol, [alice, bob, carol]);
      await writeFeedAccount(bob, 'shared-feed');
      saveSession(bob, 'session', LocalDate.of(2026, 12, 1));
      await expire(bob, [alice, carol]);

      await exchangeMessages([alice, bob, carol]);

      expect(readSession(alice.db, 'session')).toBeDefined();
      expect(readSession(carol.db, 'session')).toBeDefined();
      expect(bob.getDeviceSync()).toMatchObject({ identity: undefined, pairingError: 'registration-expired' });
      expect(readSession(bob.db, 'session')).toBeDefined();
      expect(readFeedAccount(bob.db)).toBeUndefined();
      expect(Object.keys(alice.getDeviceSync().receivers)).toEqual([carol.getDeviceSync().identity!.deviceSyncId]);
    });

    it('keeps the feed account if the other device is gone too', async () => {
      await writeFeedAccount(bob, 'shared-feed');
      await expire(alice, []);
      await expire(bob, []);

      await exchangeMessages([bob]);

      expect(bob.getDeviceSync()).toMatchObject({ identity: undefined, pairingError: 'registration-expired' });
      expect(readFeedAccount(bob.db)?.identity.id).toBe('shared-feed');
    });

    it('does not send changes from a device that the user removed', async () => {
      const carol = await createDevice(server);
      await pair(alice, carol, [alice, bob, carol]);
      saveSession(bob, 'session', LocalDate.of(2026, 12, 1));
      await alice.dispatchHandled(removeDevice({ deviceSyncId: bob.getDeviceSync().identity!.deviceSyncId }));
      await exchangeMessages([alice, carol]);
      await expire(bob, []);

      await exchangeMessages([bob, alice, carol]);

      expect(readSession(alice.db, 'session')).toBeUndefined();
      expect(readSession(carol.db, 'session')).toBeUndefined();
      expect(bob.getDeviceSync()).toMatchObject({ identity: undefined, pairingError: 'registration-expired' });
    });
  });

  it('forgets the feed account when the user stops syncing a device', async () => {
    await writeFeedAccount(bob, 'shared-feed');
    const bobId = bob.getDeviceSync().identity!.deviceSyncId;

    await bob.dispatchHandled(stopSyncingThisDevice());

    expect(bob.getDeviceSync().identity).toBeUndefined();
    expect(readFeedAccount(bob.db)).toBeUndefined();
    expect(server.hasDevice(bobId)).toBe(false);
  });

  it.each(['patch', 'aNewType'])('requires an update for a newer %s message, and keeps the message', async (type) => {
    const payload = {
      messageId: 'newer-message',
      senderDeviceSyncId: alice.getDeviceSync().identity!.deviceSyncId,
      sentAt: start.toISOString(),
      contents: { type, version: 1000 },
    } as unknown as typeof deviceSyncInboxQueueSchema.$inferInsert.payload;
    bob.db.insert(deviceSyncInboxQueueSchema).values({ messageId: 'newer-message', payload }).run();

    await bob.dispatchHandled(fetchDeviceSyncInbox());

    expect(bob.getDeviceSync().pairingError).toBe('update-required');
    expect(bob.db.select().from(deviceSyncInboxQueueSchema).all()).toHaveLength(1);
  });

  it('tells the other devices when the user stops syncing a device', async () => {
    const carol = await createDevice(server);
    await pair(alice, carol, [alice, bob, carol]);
    const aliceId = alice.getDeviceSync().identity!.deviceSyncId;
    const carolId = carol.getDeviceSync().identity!.deviceSyncId;

    await bob.dispatchHandled(stopSyncingThisDevice());
    await alice.dispatchHandled(fetchDeviceSyncInbox());
    await carol.dispatchHandled(fetchDeviceSyncInbox());

    expect(Object.keys(alice.getDeviceSync().receivers)).toEqual([carolId]);
    expect(Object.keys(carol.getDeviceSync().receivers)).toEqual([aliceId]);

    await carol.dispatchHandled(stopSyncingThisDevice());
    await exchangeMessages([alice]);

    expect(alice.getDeviceSync()).toMatchObject({ identity: undefined, receivers: {} });
    expect(server.hasDevice(aliceId)).toBe(false);
  });
});

describe('syncing the workout in progress', () => {
  const date = LocalDate.of(2026, 12, 26);
  const workout = EmptySession.with({ id: 'workout', date });
  let server: FakeServer;

  beforeEach(() => {
    server = new FakeServer();
  });

  async function createPairedDevices({ isLiveSyncOnBob }: { isLiveSyncOnBob: boolean }) {
    const alice = await createDevice(server, { isLiveSyncOn: true });
    const bob = await createDevice(server, { isLiveSyncOn: isLiveSyncOnBob });
    await pair(alice, bob, [alice, bob]);
    return { alice, bob };
  }

  function saveWorkout(device: Device, session: Session) {
    commitSyncedChange(device.db, device.dispatch as AppDispatch, (tx) => {
      writeSession(tx, session);
      return toRecordIds('sessions', [session.id]);
    });
    device.dispatch(openSession(session));
  }

  async function startWorkout(device: Device) {
    saveWorkout(device, workout);
    device.db.transaction((tx) => setActiveSession(tx, workout));
    await device.dispatchHandled(setActiveSessionId(workout.id));
  }

  function finishWorkout(device: Device) {
    device.dispatch(setActiveSessionId(undefined));
    commitSyncedChange(device.db, device.dispatch as AppDispatch, (tx) => {
      setActiveSession(tx, undefined);
      return [...toRecordIds('sessions', [workout.id]), ...endSyncedWorkout(tx, workout.id)];
    });
  }

  const readActiveSessionId = (device: Device) => selectActiveSessionId(device.getState());
  const readHistory = (device: Device) => readSessionsBetween(device.db, date, date).map((x) => x.id);

  it('shows the workout on both devices until either device finishes it', async () => {
    const { alice, bob } = await createPairedDevices({ isLiveSyncOnBob: true });
    await startWorkout(alice);
    await exchangeMessages([alice, bob]);
    expect(readActiveSessionId(bob)).toBe(workout.id);

    saveWorkout(alice, workout.with({ date: date.plusDays(1) }));
    await exchangeMessages([alice, bob]);
    expect(selectActiveSession(bob.getState())?.date).toEqual(date.plusDays(1));

    finishWorkout(bob);
    await exchangeMessages([alice, bob]);
    expect(readActiveSessionId(alice)).toBeUndefined();
    alice.expectNotDispatched(sessionFinished);
  });

  it('shows and stops the rest timer on both devices', async () => {
    const { alice, bob } = await createPairedDevices({ isLiveSyncOnBob: true });
    const restStartedAt = OffsetDateTime.parse('2026-12-26T10:00:00Z');
    const readRestStart = (device: Device) => selectActiveSession(device.getState())?.restTimer?.startedAt;
    await startWorkout(alice);
    saveWorkout(alice, workout.withRestTimerAt(restStartedAt));
    await exchangeMessages([alice, bob]);
    expect(readRestStart(bob)).toEqual(restStartedAt);

    saveWorkout(bob, selectActiveSession(bob.getState())!.with({ date: date.plusDays(1) }));
    await exchangeMessages([alice, bob]);
    expect(readRestStart(alice)).toEqual(restStartedAt);

    saveWorkout(bob, selectActiveSession(bob.getState())!.withRestTimerAt(undefined));
    await exchangeMessages([alice, bob]);
    expect(readRestStart(alice)).toBeUndefined();
  });

  it('only closes the workout on the device that leaves, and lets the device rejoin', async () => {
    const { alice, bob } = await createPairedDevices({ isLiveSyncOnBob: true });
    await startWorkout(alice);
    await exchangeMessages([alice, bob]);

    await bob.dispatchHandled(leaveWorkout());
    saveWorkout(alice, workout.with({ date: date.plusDays(1) }));
    await exchangeMessages([alice, bob]);
    expect(readActiveSessionId(alice)).toBe(workout.id);
    expect(readActiveSessionId(bob)).toBeUndefined();
    expect(readDeviceSync(bob.db)?.leftSessionId).toBe(workout.id);

    await bob.dispatchHandled(rejoinWorkout());
    expect(selectActiveSession(bob.getState())?.date).toEqual(date.plusDays(1));
  });

  it('shows the next workout on a device that left the previous workout', async () => {
    const { alice, bob } = await createPairedDevices({ isLiveSyncOnBob: true });
    await startWorkout(alice);
    await exchangeMessages([alice, bob]);
    await bob.dispatchHandled(leaveWorkout());

    finishWorkout(alice);
    await exchangeMessages([alice, bob]);
    expect(bob.getDeviceSync().leftSessionId).toBeUndefined();

    await startWorkout(alice);
    await exchangeMessages([alice, bob]);
    expect(readActiveSessionId(bob)).toBe(workout.id);
  });

  it('hides the workout from a device with live sync off until it is finished', async () => {
    const { alice, bob } = await createPairedDevices({ isLiveSyncOnBob: false });
    await startWorkout(alice);
    await exchangeMessages([alice, bob]);
    expect(readActiveSessionId(bob)).toBeUndefined();
    expect(readSession(bob.db, workout.id)).toBeDefined();
    expect(readHistory(bob)).toEqual([]);

    finishWorkout(alice);
    await exchangeMessages([alice, bob]);
    expect(readHistory(bob)).toEqual([workout.id]);
  });

  it('sends nothing about a workout on a device with live sync off until it is finished', async () => {
    const { alice, bob } = await createPairedDevices({ isLiveSyncOnBob: false });
    await startWorkout(bob);
    await exchangeMessages([alice, bob]);
    expect(readSession(alice.db, workout.id)).toBeUndefined();

    finishWorkout(bob);
    await exchangeMessages([alice, bob]);
    expect(readHistory(alice)).toEqual([workout.id]);
  });
});

describe('drift check', () => {
  let server: FakeServer;
  let alice: Device;
  let bob: Device;

  beforeEach(async () => {
    server = new FakeServer();
    alice = await createDevice(server);
    bob = await createDevice(server);
    alice.db.transaction((tx) => writeSession(tx, EmptySession.with({ id: 'session' })));
    await pair(alice, bob, [alice, bob]);
  });

  async function runDriftCheck(device: Device) {
    device.db.update(deviceSyncReceiversSchema).set({ lastDriftCheckAtMs: null }).run();
    await exchangeMessages([alice, bob]);
  }

  it('sends the records that the other device is missing', async () => {
    bob.db.transaction((tx) => {
      deleteSession(tx, 'session');
      tx.delete(deviceSyncRecordsSchema).where(eq(deviceSyncRecordsSchema.id, 'session')).run();
    });

    await runDriftCheck(alice);

    expect(readSession(bob.db, 'session')).toBeDefined();
  });

  it('sends nothing else when both devices have the same records', async () => {
    const putMessage = vi.spyOn(server, 'putMessageAsync');

    await runDriftCheck(alice);

    expect(putMessage).toHaveBeenCalledTimes(1);
  });

  it('checks for drift once a day', async () => {
    const putMessage = vi.spyOn(server, 'putMessageAsync');

    await exchangeMessages([alice, bob]);

    expect(putMessage).not.toHaveBeenCalled();
  });

  it('ignores the workout in progress on a device with live sync off', async () => {
    const workout = EmptySession.with({ id: 'workout' });
    commitSyncedChange(alice.db, alice.dispatch as AppDispatch, (tx) => {
      setActiveSession(tx, workout);
      return toRecordIds('sessions', [workout.id]);
    });
    const putMessage = vi.spyOn(server, 'putMessageAsync');

    await runDriftCheck(alice);

    expect(putMessage).toHaveBeenCalledTimes(1);
    expect(readSession(bob.db, workout.id)).toBeUndefined();
  });
});
