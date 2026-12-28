import { FormPage } from '@/components/layout/form-page';
import ExerciseMuscleSelector from '@/components/exercises/exercise-muscle-selector';
import { useOnDismiss } from '@/hooks/useOnDismiss';
import { ExerciseDescriptor } from '@liftlog/models/exercise-models';
import { useAppSelectorWithArg } from '@/store';
import { selectExerciseById, updateExercise } from '@/store/stored-sessions';
import { useTranslate } from '@tolgee/react';
import { Href, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { SegmentedGroup } from '@/components/foundation/segmented-list';
import { SegmentedListTextInput } from '@/components/foundation/segmented-list-text-input';
import { useDispatch } from 'react-redux';

export function getExerciseDescriptorEditorHref(exerciseId: string, opts?: { isNew?: boolean }): Href {
  return `/exercise-descriptor-editor?exerciseId=${encodeURIComponent(exerciseId)}${opts?.isNew ? '&isNew=1' : ''}`;
}

export function ExerciseDescriptorEditor(props: { exerciseId: string; isNew?: boolean }) {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const { dismiss } = useRouter();
  const exercise = useAppSelectorWithArg(selectExerciseById, props.exerciseId);
  const [draft, setDraft] = useState<ExerciseDescriptor>();
  const shown = draft ?? exercise;

  const update = (changes: Partial<ExerciseDescriptor>) => {
    if (shown) {
      setDraft({ ...shown, ...changes });
    }
  };

  useOnDismiss(() => {
    if (draft && exercise) {
      dispatch(updateExercise({ id: props.exerciseId, exercise: draft }));
    }
  });

  const hasExercise = !!exercise;
  useEffect(() => {
    if (!hasExercise) {
      dismiss();
    }
  }, [hasExercise, dismiss]);

  return (
    <FormPage title={props.isNew ? t('exercise.add.title') : t('exercise.edit.title')} avoidKeyboard>
      {shown && (
        <>
          <SegmentedGroup>
            <SegmentedListTextInput
              label={t('exercise.name.label')}
              value={shown.name}
              onChangeText={(name) => update({ name })}
              selectTextOnFocus={props.isNew}
              testID="exercise-name-input"
            />
            <SegmentedListTextInput
              label={t('generic.instructions.label')}
              value={shown.instructions}
              onChangeText={(instructions) => update({ instructions })}
              multiline
              testID="exercise-instructions-input"
            />
          </SegmentedGroup>
          <ExerciseMuscleSelector
            muscles={shown.muscles}
            secondaryMuscles={shown.secondaryMuscles ?? []}
            onChange={(muscles, secondaryMuscles) => update({ muscles, secondaryMuscles })}
            showMuscleMap
          />
        </>
      )}
    </FormPage>
  );
}
