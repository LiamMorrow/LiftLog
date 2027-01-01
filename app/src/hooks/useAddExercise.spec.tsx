import { useAddExercise } from '@/hooks/useAddExercise';
import { CardioExerciseBlueprint } from '@liftlog/models/blueprint-models';
import { newExerciseDescriptor } from '@liftlog/models/exercise-models';
import { RecordedWeightedExercise, Session } from '@liftlog/models/session-models';
import {
  makeRecordedExercise,
  makeSession,
  makeWeightedBlueprint,
} from '@liftlog/models/session-models/__test__/helpers';
import { Weight } from '@liftlog/models/weight';
import { showSnackbar } from '@/store/app';
import { updateStoredSession } from '@/store/stored-sessions';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { dispatch, readLatestExercises } = vi.hoisted(() => ({ dispatch: vi.fn(), readLatestExercises: vi.fn() }));
vi.mock('react-redux', () => ({ useDispatch: () => dispatch }));
vi.mock('@/store', () => ({
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({ settings: { deloadStyle: 'lighterWeight', deloadWeightPercent: 50, deloadSetsPercent: 50 } }),
  useAppSelectorWithArg: () => session,
}));
vi.mock('@/components/app-shell/services-provider', () => ({ useServices: () => ({ db: {} }) }));
vi.mock('@liftlog/database/sessions', () => ({ readLatestExercises }));
vi.mock('@tolgee/react', () => ({ useTranslate: () => ({ t: (key: string) => key }) }));

let session: Session;
const squat = makeWeightedBlueprint({ name: 'Squat', sets: 2, supersetWithNext: true, progression: [] });

describe('useAddExercise', () => {
  let undo: () => void;

  beforeEach(() => {
    session = makeSession([makeWeightedBlueprint({ name: 'Bench' })]);
    dispatch.mockImplementation((action) => {
      if (updateStoredSession.match(action)) {
        session = action.payload.update(session);
      } else if (showSnackbar.match(action)) {
        undo = action.payload.onAction!;
      }
    });
  });

  const add = (...args: Parameters<ReturnType<typeof useAddExercise>>) =>
    renderHook(() => useAddExercise('id')).result.current(...args);

  it('sets a performed exercise up as it was last time, outside any superset', () => {
    const key = squat.progressionKey();
    readLatestExercises.mockReturnValue({ [key]: makeRecordedExercise(squat, [10, 8], new Weight(80, 'kilograms')) });

    add(newExerciseDescriptor('Squat'), key);

    const added = session.recordedExercises[1] as RecordedWeightedExercise;
    expect(added.potentialSets.map((x) => [x.weight.value.toNumber(), x.set])).toEqual([
      [80, undefined],
      [80, undefined],
    ]);
    expect(added.blueprint.supersetWithNext).toBe(false);
    expect(session.blueprint.exercises).toHaveLength(2);
  });

  it('adds a cardio exercise as cardio', () => {
    add({ ...newExerciseDescriptor('Rowing'), category: 'cardio' }, undefined);

    expect(session.recordedExercises[1]!.blueprint).toBeInstanceOf(CardioExerciseBlueprint);
  });

  it('lightens what is added during a deload', () => {
    session = session.with({ deload: true });
    const key = squat.progressionKey();
    readLatestExercises.mockReturnValue({ [key]: makeRecordedExercise(squat, [10, 8], new Weight(80, 'kilograms')) });

    add(newExerciseDescriptor('Squat'), key);

    const added = session.recordedExercises[1] as RecordedWeightedExercise;
    expect(added.potentialSets.map((x) => x.weight.value.toNumber())).toEqual([40, 40]);
  });

  it('undoes the addition, unless a set was logged since', () => {
    add(newExerciseDescriptor('Curl'), undefined);
    undo();
    expect(session.recordedExercises.map((x) => x.blueprint.name)).toEqual(['Bench']);

    add(newExerciseDescriptor('Curl'), undefined);
    const curl = session.recordedExercises[1]!.blueprint as typeof squat;
    session = session.withExercise(1, makeRecordedExercise(curl, [10]));
    undo();
    expect(session.recordedExercises).toHaveLength(2);
  });
});
