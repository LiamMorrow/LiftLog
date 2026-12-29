import { getSessionExerciseEditorHref } from '@/components/workout/session-exercise-editor';
import { EmptyExerciseBlueprint } from '@liftlog/models/blueprint-models';
import { useAppSelector, useAppSelectorWithArg } from '@/store';
import { selectSession, updateStoredSession } from '@/store/stored-sessions';
import { useTranslate } from '@tolgee/react';
import { useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';

export function useAddExercise(sessionId: string | undefined) {
  const session = useAppSelectorWithArg(selectSession, sessionId ?? '');
  const useImperialUnits = useAppSelector((x) => x.settings.useImperialUnits);
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const { push } = useRouter();

  return () => {
    if (!sessionId || !session) {
      return;
    }
    const newIndex = session.recordedExercises.length;
    dispatch(
      updateStoredSession({
        sessionId,
        update: (s) =>
          s.withAddedExercise(
            EmptyExerciseBlueprint.with({ name: t('exercise.new_default_name.label') }),
            useImperialUnits,
          ),
      }),
    );
    push(getSessionExerciseEditorHref(sessionId, newIndex, { isNew: true }));
  };
}
