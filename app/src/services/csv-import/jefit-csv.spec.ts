import { describe, expect, it } from 'vitest';
import { getImportForJefit } from '@/services/csv-import';
import { parseJefitCsv } from '@/services/csv-import/jefit-csv';
import { csvImportFixtureBytes, readCsvImportFixture } from '@/services/csv-import/__test__/fixtures';
import { RecordedWeightedExercise, Session } from '@liftlog/models/session-models';

function importSample(csv?: string) {
  return getImportForJefit(
    csv !== undefined ? new TextEncoder().encode(csv) : csvImportFixtureBytes('jefit-export-lbs.csv'),
  );
}

describe('parseJefitCsv', () => {
  it('parses a JEFIT export with settings, profile bodyweight, exercise logs, and notes', () => {
    const parsed = parseJefitCsv(readCsvImportFixture('jefit-export-lbs.csv'));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.weightUnit).toBe('pounds');
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0]).toEqual({
      date: '2026-08-18',
      session: '501',
      bodyWeight: 185.4,
      exercise: 'Barbell Bench Press',
      notes: 'Paused last rep',
      sets: [
        { weight: 135, reps: 8 },
        { weight: 135, reps: 8 },
        { weight: 135, reps: 7 },
      ],
    });
    expect(parsed.rows[2]?.sets).toEqual([
      { weight: 225, reps: 5 },
      { weight: 225, reps: 5 },
      { weight: 225, reps: 5 },
    ]);
  });

  it('rejects files missing EXERCISE LOGS or required columns', () => {
    expect(parseJefitCsv('### SETTING ###########\nrow_id,mass\n1," lbs"\n')).toEqual({
      ok: false,
      error: 'Missing JEFIT section: EXERCISE LOGS',
    });
    expect(parseJefitCsv('### EXERCISE LOGS ###########\nnot,jefit\n1,2\n')).toEqual({
      ok: false,
      error: 'Missing CSV columns: mydate, ename, logs',
    });
  });
});

describe('getImportForJefit', () => {
  it('builds Sessions with bodyweight, notes, and pounds unit', () => {
    const backup = importSample();
    // ROUTINES, WORKOUT SESSIONS, CUSTOM EXERCISES, CARDIO LOGS, and FAVORITE EXERCISES are omitted.
    expect(backup.programs).toEqual({});
    expect(backup.exercises).toBeUndefined();
    expect(backup.workouts).toHaveLength(2);

    const first = backup.workouts[0]!;
    expect(first.date.toString()).toBe('2026-08-18');
    expect(first.blueprint.name).toBe('Imported from JEFIT');
    expect(first.bodyweight?.value.toNumber()).toBe(185.4);
    expect(first.bodyweight?.unit).toBe('pounds');
    expect(first.recordedExercises).toHaveLength(2);

    const bench = first.recordedExercises[0] as RecordedWeightedExercise;
    expect(bench.blueprint.name).toBe('Barbell Bench Press');
    expect(bench.notes).toBe('Paused last rep');
    expect(bench.potentialSets.map((s) => ({ w: s.weight.value.toNumber(), r: s.set?.repsCompleted }))).toEqual([
      { w: 135, r: 8 },
      { w: 135, r: 8 },
      { w: 135, r: 7 },
    ]);
  });

  it('round-trips through Session.toJSON / fromJSON', () => {
    const backup = importSample();
    for (const workout of backup.workouts) {
      const roundTripped = Session.fromJSON(workout.toJSON());
      expect(roundTripped.id).toBe(workout.id);
      expect(roundTripped.recordedExercises.length).toBe(workout.recordedExercises.length);
    }
  });

  it('reads kg exports and keeps multiple sessions on the same day separate across set edits', () => {
    const originalCsv = readCsvImportFixture('jefit-export-kg.csv');
    const editedCsv = originalCsv.replace('100x5,100x5', '105x5,105x5');

    const first = importSample(originalCsv);
    const second = importSample(editedCsv);
    expect(first.workouts).toHaveLength(2);
    expect(first.workouts[0]!.id).not.toBe(first.workouts[1]!.id);
    expect(first.workouts.map((w) => w.id)).toEqual(second.workouts.map((w) => w.id));
    const squat = first.workouts[0]!.recordedExercises[0] as RecordedWeightedExercise;
    expect(squat.potentialSets[0]!.weight.unit).toBe('kilograms');
  });

  it('throws when only cardio or timed rows are present', () => {
    const csv = [
      '### EXERCISE LOGS ####################################',
      '_id,mydate,eid,belongSys,ename,logs,record,belongsession',
      '1,2026-08-22,317,1,"Running","0x0,0x2,0x0,0x0,0x900",0,1',
      '2,2026-08-22,631,1,"Plank","0x0,0x0,0x0,0x0,0x60",0,1',
    ].join('\n');
    expect(() => importSample(csv)).toThrow(/No workout rows found in CSV/);
  });
});
