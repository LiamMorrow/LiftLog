import { beginFeedImport, importBackupData, importData, importDataProto, importDataSql } from '@/store/settings';
import { addImportBackupEffects } from '@/store/settings/import-backup-effects';
import { createAddEffectTestBed } from '@/utils/__test__/add-effect-testbed';
import { describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { resolve } from 'path';
import { FeedBackupData } from '@liftlog/models/backup';
import { FeedIdentity } from '@liftlog/models/feed-models';
import { ProgramBlueprint } from '@liftlog/models/blueprint-models';
import { EmptySession, RecordedWeightedExercise, Session } from '@liftlog/models/session-models';
import {
  makeRecordedExercise,
  makeSession,
  makeWeightedBlueprint,
} from '@liftlog/models/session-models/__test__/helpers';
import { Weight } from '@liftlog/models/weight';
import { uuid } from '@liftlog/models/utils/uuid';
import { upsertExercises, upsertStoredSessions } from '@/store/stored-sessions';
import { upsertSavedPlans } from '@/store/program';
import { showSnackbar } from '@/store/app';

describe('import-backup-effects', () => {
  it('dispatches a valid import when the sqlite db is there', async () => {
    const realBytes = await readFile(resolve(__dirname, '../../utils/__test__/export.liftlogbackup.sqlite.gz'));
    const testBed = createAddEffectTestBed({
      services: {
        filePickerService: {
          pickFile: vi.fn().mockResolvedValue({ bytes: realBytes }),
        },
        tolgee: { t: (s: string) => s },
      },
    });

    addImportBackupEffects(testBed.addEffect);
    await testBed.dispatchHandled(importData());
    const importDataSqlAction = testBed.getDispatchedAction(importDataSql);

    await testBed.dispatchHandled(importDataSqlAction);

    const dispatchedImport = testBed.getDispatchedAction(importBackupData);
    expect(dispatchedImport.payload.workouts).toHaveLength(420);
    expect(dispatchedImport.payload.feed).toBeUndefined();
    expect(Object.values(dispatchedImport.payload.programs)).toHaveLength(13);
    expect(Object.values(dispatchedImport.payload.exercises ?? {})).toHaveLength(962);
    expect(dispatchedImport.payload.successMessage).toBe('backup.restore_complete.message');
  });

  it('dispatches a valid import when it is a proto', async () => {
    const realBytes = await readFile(resolve(__dirname, '../../utils/__test__/export.liftlogbackup.protobuf.gz'));
    const testBed = createAddEffectTestBed({
      services: {
        filePickerService: {
          pickFile: vi.fn().mockResolvedValue({ bytes: realBytes }),
        },
        tolgee: { t: (s: string) => s },
      },
    });

    addImportBackupEffects(testBed.addEffect);
    await testBed.dispatchHandled(importData());
    const importDataSqlAction = testBed.getDispatchedAction(importDataProto);

    await testBed.dispatchHandled(importDataSqlAction);

    const dispatchedImport = testBed.getDispatchedAction(importBackupData);
    expect(dispatchedImport.payload.workouts).toHaveLength(85);
    expect(dispatchedImport.payload.feed).toBeUndefined();
    expect(Object.values(dispatchedImport.payload.programs)).toHaveLength(0);
    expect(dispatchedImport.payload.successMessage).toBe('backup.restore_complete.message');
  });
  it('dispatches the appropriate actions when importing', async () => {
    const testBed = createAddEffectTestBed({
      initialState: { settings: { useImperialUnits: false } },
      services: {
        tolgee: { t: (s: string) => s },
      },
    });
    addImportBackupEffects(testBed.addEffect);

    const mockWorkouts = [EmptySession, EmptySession.with({ id: uuid() })] as Session[];
    const mockPrograms = {} as Record<string, ProgramBlueprint>;
    const mockExercises = {
      custom: {
        name: 'Custom exercise',
        force: null,
        level: '',
        mechanic: null,
        equipment: null,
        muscles: [],
        instructions: '',
        category: '',
      },
    };
    const mockFeed: FeedBackupData = {
      identity: {} as FeedIdentity,
      feedItems: [],
      friends: [],
    };

    await testBed.dispatchHandled(
      importBackupData({
        workouts: mockWorkouts,
        programs: mockPrograms,
        exercises: mockExercises,
        feed: mockFeed,
        successMessage: 'backup.restore_complete.message',
      }),
    );

    expect(testBed.getDispatchedAction(upsertStoredSessions).payload.map((x) => x.id)).toEqual(
      mockWorkouts.map((x) => x.id),
    );
    expect(testBed.getDispatchedAction(upsertSavedPlans).payload).toBe(mockPrograms);
    expect(testBed.getDispatchedAction(upsertExercises).payload).toBe(mockExercises);
    expect(testBed.getDispatchedAction(showSnackbar).payload.text).toBe('backup.restore_complete.message');
    expect(testBed.getDispatchedAction(beginFeedImport).payload).toBe(mockFeed);
  });

  it('shows the provided successMessage', async () => {
    const testBed = createAddEffectTestBed({
      initialState: { settings: { useImperialUnits: false } },
      services: {
        tolgee: { t: (s: string) => s },
      },
    });
    addImportBackupEffects(testBed.addEffect);

    await testBed.dispatchHandled(
      importBackupData({
        workouts: [],
        programs: {},
        successMessage: 'Imported 3 workout(s)',
      }),
    );

    expect(testBed.getDispatchedAction(showSnackbar).payload.text).toBe('Imported 3 workout(s)');
  });

  it('coalesces nil weight units to the preferred unit', async () => {
    const testBed = createAddEffectTestBed({
      initialState: { settings: { useImperialUnits: true } },
      services: {
        tolgee: { t: (s: string) => s },
      },
    });
    addImportBackupEffects(testBed.addEffect);
    const blueprint = makeWeightedBlueprint();
    const session = makeSession([blueprint]).with({
      recordedExercises: [makeRecordedExercise(blueprint, [5, undefined], new Weight(20, 'nil'))],
    });

    await testBed.dispatchHandled(importBackupData({ workouts: [session], programs: {}, successMessage: '' }));

    const [imported] = testBed.getDispatchedAction(upsertStoredSessions).payload;
    const exercise = imported!.recordedExercises[0] as RecordedWeightedExercise;
    expect(exercise.potentialSets.map((x) => x.weight)).toEqual([new Weight(20, 'pounds'), new Weight(20, 'pounds')]);
  });

  it('does not dispatch beginFeedImport when feed is absent', async () => {
    const testBed = createAddEffectTestBed({
      initialState: { settings: { useImperialUnits: false } },
      services: {
        tolgee: { t: (s: string) => s },
      },
    });
    addImportBackupEffects(testBed.addEffect);

    await testBed.dispatchHandled(
      importBackupData({
        workouts: [],
        programs: {},
        feed: undefined,
        successMessage: 'backup.restore_complete.message',
      }),
    );

    testBed.expectNotDispatched(beginFeedImport);
  });
});
