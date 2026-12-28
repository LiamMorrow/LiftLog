// @vitest-environment node
import { LocalDate } from '@js-joda/core';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivePlanId, TestDevices } from '../__test__/test-devices';
import { confirm } from '../confirm';
import type { ExportedRecord } from '../exported-record';
import type { JsonObject } from '../json';
import { RecordSelection, selectPlans, selectWorkouts } from '../select-records';
import { apply, ApplyOptions } from './apply';
import { edit } from './edit';
import { get } from './get';
import { sync } from './sync';
import { undo } from './undo';
import { unpair } from './unpair';

vi.mock('../confirm', () => ({ confirm: vi.fn() }));

let devices: TestDevices;
let output: string[];
let warnings: string[];

beforeEach(async () => {
  devices = await TestDevices.create();
  output = [];
  warnings = [];
  vi.spyOn(console, 'log').mockImplementation((text: string) => void output.push(text));
  vi.spyOn(console, 'error').mockImplementation((text: string) => void warnings.push(text));
  setTerminal(true);
});

afterEach(() => {
  devices.delete();
  vi.restoreAllMocks();
  vi.mocked(confirm).mockReset();
});

describe('get', () => {
  it('gets the changes that are waiting on the server', async () => {
    await devices.changeWorkoutOnPhone('workout-1', (x) => x.with({ date: LocalDate.of(2025, 5, 5) }));
    expect(devices.waitingMessageCount).toBe(1);

    const [workout] = await getRecords(selectWorkouts({ id: ['workout-1'] }));

    expect(workout?.value?.date).toBe('2025-05-05');
    expect(devices.waitingMessageCount).toBe(0);
    expect(warnings).toEqual([]);
  });

  it('uses the copy on this computer if the server is not reachable', async () => {
    devices.server.isReachable = false;

    expect(await getRecords(selectWorkouts({}))).toHaveLength(3);
    expect(warnings).toEqual([expect.stringContaining('The data may be out of date.')]);
  });

  it.each([
    ['exercise', { exercise: 'PULL' }, ['workout-1', 'workout-2', 'workout-3']],
    ['another exercise', { exercise: 'squat' }, []],
    ['dates', { from: LocalDate.of(2026, 1, 2), to: LocalDate.of(2026, 1, 2) }, ['workout-2']],
    ['latest', { latest: 2 }, ['workout-2', 'workout-3']],
    ['ids', { id: ['workout-3', 'missing'] }, ['workout-3']],
  ])('filters workouts by %s', async (_, filters, expectedIds) => {
    expect((await getRecords(selectWorkouts(filters))).map((x) => x.id)).toEqual(expectedIds);
  });
});

describe('apply', () => {
  it('saves the changes on every device, and undo reverts them', async () => {
    const workouts = await getRecords(selectWorkouts({}));

    await applyRecords(workouts.map(renameExercise), { yes: true });
    expect(await readExerciseNameOnPhone('workout-3')).toBe('Pull-ups');
    expect(output).toContain('recordedExercises[].blueprint.name: "Pull ups" -> "Pull-ups" (3 workouts)');

    await undo();
    expect(await readExerciseNameOnPhone('workout-3')).toBe('Pull ups');
    expect(await getRecords(selectWorkouts({}))).toEqual(workouts);
    await expect(undo()).rejects.toThrow('There is nothing to undo.');
  });

  it('adds and deletes records', async () => {
    const [plan] = await getRecords(selectPlans({}));

    await applyRecords(
      [
        { type: 'plan', id: 'weekly', value: { ...plan!.value, name: 'Weekly' } },
        { type: 'workout', id: 'workout-1', value: null },
      ],
      { yes: true },
    );
    expect(await devices.readPlanNamesOnPhone()).toEqual(expect.arrayContaining(['My plan', 'Weekly']));
    expect(await devices.readWorkoutOnPhone('workout-1')).toBeUndefined();

    await undo();
    expect(await devices.readPlanNamesOnPhone()).toEqual(['My plan']);
    expect(await devices.readWorkoutOnPhone('workout-1')).toBeDefined();
  });

  it.each([
    ['the user declines', {}],
    ['it is a dry run', { dryRun: true }],
  ])('changes nothing if %s', async (_, options) => {
    vi.mocked(confirm).mockResolvedValue(false);

    await applyRecords((await getRecords(selectWorkouts({}))).map(renameExercise), options);

    expect(output).toContain('recordedExercises[].blueprint.name: "Pull ups" -> "Pull-ups" (3 workouts)');
    expect(await readExerciseNameOnPhone('workout-1')).toBe('Pull ups');
  });

  it('needs a terminal to ask in', async () => {
    setTerminal(false);

    await expect(applyRecords([], {})).rejects.toThrow('Add --yes');
  });

  it('refuses a record that changed on the phone after the export', async () => {
    const [first, second] = await getRecords(selectWorkouts({}));
    await devices.changeWorkoutOnPhone('workout-1', (x) => x.with({ date: LocalDate.of(2025, 5, 5) }));

    await expect(applyRecords([renameExercise(first!), renameExercise(second!)], { yes: true })).rejects.toThrow(
      'workout workout-1 was changed after you exported it',
    );
    expect(await readExerciseNameOnPhone('workout-2')).toBe('Pull ups');
  });

  it('skips a record that was not edited, even if it changed on the phone', async () => {
    const [first, second] = await getRecords(selectWorkouts({}));
    await devices.changeWorkoutOnPhone('workout-1', (x) => x.with({ date: LocalDate.of(2025, 5, 5) }));

    await applyRecords([first!, renameExercise(second!)], { yes: true });

    expect((await devices.readWorkoutOnPhone('workout-1'))?.date.toString()).toBe('2025-05-05');
    expect(await readExerciseNameOnPhone('workout-2')).toBe('Pull-ups');
  });

  it.each<[string, (workout: ExportedRecord) => unknown, string]>([
    ['an unknown field', (x) => withValue(x, { mood: 'good' }), 'unknown fields: mood'],
    ['another id in the value', (x) => ({ ...x, id: 'other' }), 'value/id must be "other"'],
    ['an empty value', (x) => ({ ...x, value: {} }), 'value has an unknown format'],
    ['no value', ({ type, id }) => ({ type, id }), 'the value has to be an object'],
    ['a type that does not exist', (x) => ({ ...x, type: 'friend' }), 'expected {"type": "workout"'],
    [
      'a value that the app does not allow',
      (x) => withValue(x, { bodyweight: { value: '-5', unit: 'kilograms' } }),
      'bodyweight must not be negative',
    ],
    ['a deleted active plan', () => ({ type: 'plan', id: ActivePlanId, value: null }), 'cannot be deleted'],
  ])('refuses the whole file if a record has %s', async (_, toInvalidRecord, message) => {
    const [first, second] = await getRecords(selectWorkouts({}));

    await expect(applyRecords([renameExercise(second!), toInvalidRecord(first!)], { yes: true })).rejects.toThrow(
      message,
    );
    expect(await readExerciseNameOnPhone('workout-2')).toBe('Pull ups');
  });

  it('saves nothing if the server is not reachable', async () => {
    const workouts = await getRecords(selectWorkouts({}));
    devices.server.isReachable = false;

    await expect(applyRecords(workouts.map(renameExercise), { yes: true })).rejects.toThrow('Could not fetch changes');
    expect(await getRecords(selectWorkouts({}))).toEqual(workouts);
  });
});

describe('undo', () => {
  it('refuses if a record changed on the phone since then', async () => {
    await applyRecords((await getRecords(selectWorkouts({}))).map(renameExercise), { yes: true });
    await devices.readWorkoutOnPhone('workout-1');
    await devices.changeWorkoutOnPhone('workout-1', (x) => x.with({ date: LocalDate.of(2025, 5, 5) }));

    await expect(undo()).rejects.toThrow('workout workout-1: changed on one of your devices');
    expect(await readExerciseNameOnPhone('workout-2')).toBe('Pull-ups');
  });
});

describe('edit', () => {
  it('applies what the user saved in the editor', async () => {
    setEditor((text) => text.replace('Pull ups', 'Pull-ups'));
    vi.mocked(confirm).mockResolvedValue(true);

    await edit(selectWorkouts({ latest: 1 }));

    expect(await readExerciseNameOnPhone('workout-3')).toBe('Pull-ups');
  });

  it('keeps the file of a user who gives up on a mistake', async () => {
    setEditor(() => '[{ oops');
    vi.mocked(confirm).mockResolvedValue(false);

    await edit(selectWorkouts({ latest: 1 }));

    const path = output.at(-1)?.replace('Your edits are in ', '') ?? '';
    expect(warnings).toEqual([expect.stringContaining('The file is not valid JSON')]);
    expect(readFileSync(path, 'utf8')).toBe('[{ oops');
    rmSync(dirname(path), { recursive: true });
    expect(await readExerciseNameOnPhone('workout-3')).toBe('Pull ups');
  });
});

describe('unpair', () => {
  it('stops syncing on both devices, and keeps the data', async () => {
    await unpair({ yes: true });

    await devices.readWorkoutOnPhone('workout-1');
    expect(devices.phoneReceiverNames).toEqual([]);
    await expect(sync()).rejects.toThrow('This computer is not paired.');
    expect(await getRecords(selectWorkouts({}))).toHaveLength(3);
  });

  it('changes nothing if the user declines', async () => {
    vi.mocked(confirm).mockResolvedValue(false);

    await unpair({});

    expect(confirm).toHaveBeenCalledWith('Stop syncing this computer with Phone?');
    expect(devices.phoneReceiverNames).toEqual(['Laptop']);
    await sync();
  });
});

it('tells the user when another device removed this computer', async () => {
  await devices.removeComputerOnPhone();

  await expect(sync()).rejects.toThrow('This computer was removed from another device.');
});

it('tells the user to pair a computer that has never been paired', async () => {
  vi.stubEnv('LIFTLOG_HOME', join(devices.directory, 'another-computer'));

  await expect(get(selectWorkouts({}), {})).rejects.toThrow('Run the pair command first.');
  expect(existsSync(join(devices.directory, 'another-computer'))).toBe(false);
});

async function getRecords(selectRecords: RecordSelection): Promise<ExportedRecord[]> {
  const path = join(devices.directory, 'get.jsonl');
  await get(selectRecords, { output: path });
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as ExportedRecord);
}

async function applyRecords(records: unknown[], options: ApplyOptions) {
  const path = join(devices.directory, 'apply.jsonl');
  writeFileSync(path, records.map((x) => JSON.stringify(x)).join('\n'));
  await apply(path, options);
}

async function readExerciseNameOnPhone(workoutId: string) {
  return (await devices.readWorkoutOnPhone(workoutId))?.recordedExercises[0]?.blueprint.name;
}

function renameExercise(record: ExportedRecord): ExportedRecord {
  return JSON.parse(JSON.stringify(record).replace('Pull ups', 'Pull-ups')) as ExportedRecord;
}

function withValue(record: ExportedRecord, value: JsonObject): ExportedRecord {
  return { ...record, value: { ...record.value, ...value } };
}

function setTerminal(isTTY: boolean) {
  vi.spyOn(process, 'stdin', 'get').mockReturnValue({ isTTY } as typeof process.stdin);
}

function setEditor(changeText: (text: string) => string) {
  const path = join(devices.directory, 'editor.mjs');
  writeFileSync(
    path,
    `import { readFileSync, writeFileSync } from 'node:fs';
    const path = process.argv[2];
    writeFileSync(path, (${changeText.toString()})(readFileSync(path, 'utf8')));`,
  );
  vi.stubEnv('VISUAL', `node "${path}"`);
}
