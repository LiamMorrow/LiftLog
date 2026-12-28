import { LocalDate } from '@js-joda/core';
import type { Database } from '@liftlog/database/database';
import { readPrograms, setActiveProgram, writeProgram } from '@liftlog/database/programs';
import { readSession, writeSession } from '@liftlog/database/sessions';
import { ProgramBlueprint, WeightedExerciseBlueprint } from '@liftlog/models/blueprint-models';
import { EmptySession, RecordedWeightedExercise, Session } from '@liftlog/models/session-models';
import { recordChanges, toRecordIds } from '@liftlog/sync/db/device-sync-records';
import { confirmPairingConnection, createPairing } from '@liftlog/sync/device-sync/pairing';
import { removeDevice } from '@liftlog/sync/device-sync/remove-device';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';
import { getDatabasePath } from '../data-directory';
import { openDatabase, OpenDatabase } from '../database';
import { SyncDevice } from '../sync-device';
import { FakeServer } from './fake-server';

export const ActivePlanId = 'active-plan';

/** A phone that is paired with this computer. The commands use the database of the computer. */
export class TestDevices {
  private constructor(
    readonly directory: string,
    readonly server: FakeServer,
    private readonly phoneDatabase: OpenDatabase,
    private readonly phone: SyncDevice,
  ) {}

  static async create(): Promise<TestDevices> {
    const directory = mkdtempSync(join(tmpdir(), 'liftlog-cli-spec-'));
    const server = new FakeServer();
    vi.stubEnv('LIFTLOG_HOME', join(directory, 'computer'));
    vi.stubGlobal('fetch', server.fetch);
    const phoneDatabase = await openDatabase(join(directory, 'phone', 'liftlog.db'));
    writeInitialData(phoneDatabase.db);
    const phone = new SyncDevice(phoneDatabase.db, { retriesTasks: false });
    const computerDatabase = await openDatabase(getDatabasePath());
    await pair(phone, new SyncDevice(computerDatabase.db, { retriesTasks: false }));
    computerDatabase.close();
    return new TestDevices(directory, server, phoneDatabase, phone);
  }

  /** The messages on the server that this computer has not fetched. */
  get waitingMessageCount(): number {
    return this.server.countWaitingMessages(Object.keys(this.phone.host.state.get().receivers)[0]!);
  }

  get phoneReceiverNames(): string[] {
    return Object.values(this.phone.host.state.get().receivers).map((x) => x.name);
  }

  async readWorkoutOnPhone(id: string): Promise<Session | undefined> {
    await this.phone.sync();
    return readSession(this.phoneDatabase.db, id);
  }

  async readPlanNamesOnPhone(): Promise<string[]> {
    await this.phone.sync();
    return Object.values(readPrograms(this.phoneDatabase.db)).map((x) => x.name);
  }

  async changeWorkoutOnPhone(id: string, change: (workout: Session) => Session) {
    this.phoneDatabase.db.transaction((tx) => {
      writeSession(tx, change(readSession(tx, id)!));
      recordChanges(tx, toRecordIds('sessions', [id]));
    });
    await this.phone.sendChanges();
  }

  async removeComputerOnPhone() {
    const [computerId] = Object.keys(this.phone.host.state.get().receivers);
    await removeDevice(this.phone.host, computerId!);
    await this.phone.finishTasks();
  }

  delete() {
    this.phoneDatabase.close();
    rmSync(this.directory, { recursive: true });
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
}

/** Has the workouts "workout-1" to "workout-3", and an active plan. */
function writeInitialData(db: Database) {
  const pullUps = RecordedWeightedExercise.empty(
    WeightedExerciseBlueprint.empty().with({ name: 'Pull ups' }),
    'kilograms',
  );
  db.transaction((tx) => {
    for (const day of [1, 2, 3]) {
      const workout = EmptySession.with({
        id: `workout-${day}`,
        date: LocalDate.of(2026, 1, day),
        recordedExercises: [pullUps],
      });
      writeSession(tx, workout);
    }
    writeProgram(tx, ActivePlanId, new ProgramBlueprint('My plan', [], LocalDate.of(2026, 1, 1)));
    setActiveProgram(tx, ActivePlanId);
  });
}

async function pair(phone: SyncDevice, computer: SyncDevice) {
  await createPairing().startListening(computer.host, { deviceName: 'Laptop', keepsWorkouts: false });
  const { identity, pairingState } = computer.host.state.get();
  if (!identity || pairingState.type !== 'listening') {
    throw new Error('The computer is not listening');
  }
  await createPairing().sendPairInvite(phone.host, {
    link: {
      deviceSyncId: identity.deviceSyncId,
      publicKey: pairingState.rsaKeyPair.publicKey,
      backendUrl: undefined,
      syncsFeed: false,
    },
    deviceName: 'Phone',
    usesSameBackend: true,
  });
  await fetchInbox(computer);
  confirmPairingConnection(computer.host);
  await computer.finishTasks();
  for (let round = 0; round < 5; round++) {
    await fetchInbox(phone);
    await fetchInbox(computer);
  }
  if ([phone, computer].some((x) => x.host.state.get().pairingState.type !== 'not-pairing')) {
    throw new Error('Pairing did not finish');
  }
}

async function fetchInbox(device: SyncDevice) {
  device.host.tasks.fetchInbox();
  await device.finishTasks();
}
