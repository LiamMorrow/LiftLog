import { useServices } from '@/components/app-shell/services-provider';
import { readLatestExercises } from '@liftlog/database/sessions';
import { CardioExerciseBlueprint, ProgressionKey, WeightedExerciseBlueprint } from '@liftlog/models/blueprint-models';
import { deloadExercise } from '@liftlog/models/deload';
import { ExerciseDescriptor } from '@liftlog/models/exercise-models';
import { RecordedWeightedExercise } from '@liftlog/models/session-models';
import { nextRecordedExercise } from '@/services/session-service';
import { useAppSelector, useAppSelectorWithArg } from '@/store';
import { showSnackbar } from '@/store/app';
import { selectSession, updateStoredSession } from '@/store/stored-sessions';
import { useTranslate } from '@tolgee/react';
import { useDispatch } from 'react-redux';

/** Adds an exercise to a session, set up the way it was last performed when `lastPerformedAs` is given. */
export function useAddExercise(sessionId: string) {
  const { db } = useServices();
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const settings = useAppSelector((x) => x.settings);
  const session = useAppSelectorWithArg(selectSession, sessionId);

  return ({ name, category }: ExerciseDescriptor, lastPerformedAs: ProgressionKey | undefined) => {
    const last = lastPerformedAs && readLatestExercises(db, [lastPerformedAs])[lastPerformedAs];
    const empty = category === 'cardio' ? CardioExerciseBlueprint.empty() : WeightedExerciseBlueprint.empty();
    const previous = last?.blueprint ?? empty.with({ name });
    const blueprint =
      previous instanceof WeightedExerciseBlueprint ? previous.with({ supersetWithNext: false }) : previous;
    let added = nextRecordedExercise(blueprint, last, settings.useImperialUnits ? 'pounds' : 'kilograms');
    if (added instanceof RecordedWeightedExercise && session?.deload) {
      added = deloadExercise(added, {
        style: settings.deloadStyle,
        weightPercent: settings.deloadWeightPercent,
        setsPercent: settings.deloadSetsPercent,
      });
    }

    dispatch(
      updateStoredSession({
        sessionId,
        update: (s) =>
          s.with({
            blueprint: s.blueprint.withAddedExercise(blueprint),
            recordedExercises: [...s.recordedExercises, added],
          }),
      }),
    );
    dispatch(
      showSnackbar({
        text: t('exercise.added_to_workout.message', { exercise: blueprint.name }),
        action: t('generic.undo.button'),
        onAction: () =>
          dispatch(
            updateStoredSession({
              sessionId,
              update: (s) => {
                const index = s.recordedExercises.findLastIndex((x) => x.blueprint.name === blueprint.name);
                return s.recordedExercises[index]?.isStarted === false ? s.withRemovedExercise(index) : s;
              },
            }),
          ),
      }),
    );
  };
}
