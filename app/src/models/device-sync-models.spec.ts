import { CardioExerciseBlueprint, CardioExerciseSetBlueprint, ProgramBlueprint } from '@/models/blueprint-models';
import { Changed, ChangedRecord, DeviceSyncMessage, DeviceSyncPatch } from '@/models/device-sync-models';
import { EmptySession, RecordedCardioExercise, RestTimer, Session } from '@/models/session-models';
import { AnyVersionDeviceSyncMessageJSON } from '@/models/storage/versions/any';
import { deviceSyncMessageMigrations } from '@/models/storage/versions/migrations';
import { UnsupportedVersionError } from '@/models/storage/versions/migrations/migrator';
import { Instant, LocalDate, OffsetDateTime } from '@js-joda/core';
import { describe, expect, it } from 'vitest';

const changedAt = Instant.parse('2026-12-26T10:00:00Z');
const program = new ProgramBlueprint('PPL', [], LocalDate.parse('2026-01-01'));

const message = new DeviceSyncMessage(
  'message-1',
  'alice',
  Instant.parse('2026-12-26T10:00:01Z'),
  new DeviceSyncPatch({
    sessions: [new ChangedRecord<Session>('deleted-session', 'deleted', changedAt, 'alice')],
    activeSessionId: new Changed(undefined, changedAt, 'alice'),
    programs: [new ChangedRecord('ppl', program, changedAt, 'alice')],
  }),
);

function receive(json: unknown): DeviceSyncMessage {
  const received = JSON.parse(JSON.stringify(json)) as AnyVersionDeviceSyncMessageJSON;
  return DeviceSyncMessage.fromJSON(deviceSyncMessageMigrations.migrate(received));
}

describe('DeviceSyncMessage', () => {
  it('keeps changed and deleted records through JSON', () => {
    expect(receive(message)).toEqual(message);
  });

  it('keeps the running timers of the workout in progress through JSON', () => {
    const startedAt = OffsetDateTime.parse('2026-12-26T09:58:00Z');
    const treadmill = RecordedCardioExercise.empty(
      CardioExerciseBlueprint.empty().with({ name: 'Treadmill', sets: [CardioExerciseSetBlueprint.empty()] }),
    );
    const workout = EmptySession.with({
      id: 'workout',
      recordedExercises: [treadmill.withSet(0, (set) => set.withTimerStarted(startedAt))],
      restTimer: new RestTimer(startedAt, startedAt.plusSeconds(30)),
    });
    const patch = new DeviceSyncPatch({
      sessions: [
        new ChangedRecord<Session>('finished', EmptySession.with({ id: 'finished' }), changedAt, 'alice'),
        new ChangedRecord<Session>('workout', workout, changedAt, 'alice'),
      ],
    });

    const { contents } = receive(new DeviceSyncMessage('message-1', 'alice', changedAt, patch));
    const [finished, received] = (contents as DeviceSyncPatch).sessions.map((x) => x.value as Session);

    expect(finished?.restTimer).toBeUndefined();
    expect(received?.restTimer?.equals(workout.restTimer)).toBe(true);
    expect(received?.runningCardioSet?.set.currentBlockStartTime).toEqual(startedAt);
  });

  it('migrates records from an older app version', () => {
    const json = message.toJSON();
    const oldProgram = { name: 'PPL', sessions: [], lastEdited: '2026-01-01' };

    const received = receive({
      ...json,
      contents: {
        ...json.contents,
        programs: [{ id: 'ppl', value: oldProgram, changedAt: changedAt.toString(), changedBy: 'alice' }],
      },
    });

    expect(received).toEqual(message);
  });

  it('rejects contents from a newer app version', () => {
    const json = message.toJSON();

    expect(() => receive({ ...json, contents: { ...json.contents, version: 99 } })).toThrow(UnsupportedVersionError);
  });
});
