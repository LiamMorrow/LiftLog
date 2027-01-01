import { LiftLog } from '@/gen/proto';
import { ProtobufToJsonV1Migrator } from '@/services/legacy-protobuf/protobuf-migrator';
import { Session } from '@liftlog/models/session-models';
import { sessionMigrations } from '@liftlog/models/storage/versions/migrations/session';
import { Weight } from '@liftlog/models/weight';
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { gunzipSync } from 'zlib';

/*
 * A real export from the original C# app, and the suite's only end-to-end evidence that migrations
 * work on data no fixture wrote. It holds no `range` or `perSet` configs, bodyweight exercises,
 * supersets, cardio, `kilograms`/`pounds` weights, or set-count mismatches - per-step fixtures cover those.
 */
describe('a backup from the original liftlog', () => {
  const sessions = fromSessionHistoryDao(
    LiftLog.Ui.Models.SessionHistoryDao.SessionHistoryDaoV2.decode(
      gunzipSync(readFileSync(__dirname + '/' + 'export.liftlogbackup.gz')),
    ),
  );
  const weighted = sessions.flatMap((s) => s.recordedExercises.filter((e) => e.type === 'RecordedWeightedExercise'));
  const sets = weighted.flatMap((e) => e.potentialSets);

  it('decodes every session', () => {
    expect(sessions.length).toBe(85);
    expect(sessions.filter((s) => s.bodyweight).length).toBe(36);
    expect(weighted.length).toBe(523);
  });

  it('totals the same weight and bodyweight', () => {
    const totalWeightLifted = sessions.map((x) => x.totalWeightLifted('kilograms')).reduce((a, b) => a.plus(b));
    const bodyweightSum = sessions
      .values()
      .map((x) => x.bodyweight)
      .reduce((a, b) => (a && b ? a.plus(b) : a ? a : b));

    expect(totalWeightLifted).toEqual(new Weight(705959.136, 'kilograms'));
    expect(bodyweightSum).toEqual(new Weight(3065.3, 'nil'));
  });

  it('resolves the same progression lineages', () => {
    expect(new Set(weighted.map((e) => e.progressionKey())).size).toBe(50);
    expect(new Set(weighted.map((e) => e.movementKey())).size).toBe(34);
  });

  it('keeps recorded and unrecorded sets distinct', () => {
    expect(sets.length).toBe(1654);
    expect(sets.filter((s) => s.set).length).toBe(1614);
    expect(sets.filter((s) => !s.set).length).toBe(40);
    expect(sets.filter((s) => s.set?.repsCompleted === 0).length).toBe(2);
    expect(sets.reduce((total, s) => total + (s.set?.repsCompleted ?? 0), 0)).toBe(15062);
  });

  /** Assisted work is stored as a negative load, so a dropped sign loses it. */
  it('preserves zero and negative loads', () => {
    expect(sets.filter((s) => s.weight.value.isZero()).length).toBe(201);
    expect(sets.filter((s) => s.weight.value.isNegative()).length).toBe(75);
    expect(new Set(sets.map((s) => s.weight.unit))).toEqual(new Set(['nil']));
  });
});

function fromSessionHistoryDao(
  sessionHistoryModel: LiftLog.Ui.Models.SessionHistoryDao.SessionHistoryDaoV2,
): Session[] {
  return sessionHistoryModel.completedSessions.map((item) =>
    Session.fromJSON(sessionMigrations.migrate(ProtobufToJsonV1Migrator.migrateSession(item))),
  );
}
