import migrations from '@/drizzle/migrations';
import { readSession } from '@/db/sessions';
import { RecordedWeightedExercise, Session } from '@/models/session-models';
import {
  makeRecordedExercise,
  makeSession,
  makeWeightedBlueprint,
  tickAt,
} from '@/models/session-models/__test__/helpers';
import { Weight } from '@/models/weight';
import { migrateDatabase, type MigrationBundle } from '@/services/database-migration-service';
import { jsMigrations } from '@/services/js-migrations';
import { sql } from 'drizzle-orm';
import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { openDatabaseAsync } from 'expo-sqlite';
import { describe, expect, it } from 'vitest';

const upTo = (tag: string): MigrationBundle => ({
  ...migrations,
  journal: { ...migrations.journal, entries: migrations.journal.entries.filter((x) => x.tag <= tag) },
});
const pinnedUpTo = (tag: string) => jsMigrations.filter((x) => x.after <= tag);

async function createLegacyDb(sessions: Session[]): Promise<ExpoSQLiteDatabase> {
  const db = drizzle(await openDatabaseAsync(':memory:'));
  await migrateDatabase(db, upTo('0008_far_catseye'), []);
  for (const session of sessions) {
    db.run(
      sql`INSERT INTO session (id, active, payload) VALUES (${session.id}, 0, ${JSON.stringify(session.toJSON())})`,
    );
  }
  return db;
}

function poweredWorkout() {
  const row = makeWeightedBlueprint({ name: 'Keiser row', trackPower: true });
  const squat = makeWeightedBlueprint();
  return makeSession([row, squat]).with({
    recordedExercises: [
      makeRecordedExercise(row, [10, 10, undefined], new Weight(40, 'kilograms'), (index) => tickAt(9, index))
        .withPower(0, 250)
        .withPower(1, 312),
      makeRecordedExercise(squat, [5], new Weight(100, 'kilograms'), () => tickAt(9, 30)),
    ],
  });
}

const json = (session: Session | undefined) => session && Session.fromJSON(session.toJSON()).toJSON();

describe('BACKFILL_SESSION_POWER', () => {
  it('brings back the power a session logged before relational storage', async () => {
    const session = poweredWorkout();
    const db = await createLegacyDb([session]);

    await migrateDatabase(db, migrations, jsMigrations);

    expect(json(readSession(db, session.id))).toEqual(json(session));
  });

  it('leaves alone a set that changed after the sessions were exploded', async () => {
    const session = poweredWorkout();
    const db = await createLegacyDb([session]);
    await migrateDatabase(db, upTo('0018_session_deload'), pinnedUpTo('0018_session_deload'));
    db.run(
      sql`UPDATE weighted_set SET completedAtMs = completedAtMs + 1 WHERE sessionId = ${session.id} AND exerciseOrd = 0 AND ord = 1`,
    );

    await migrateDatabase(db, migrations, jsMigrations);

    const row = readSession(db, session.id)!.recordedExercises[0] as RecordedWeightedExercise;
    expect(row.blueprint.trackPower).toBe(true);
    expect(row.potentialSets.map((set) => set.set?.power)).toEqual([250, undefined, undefined]);
  });
});
