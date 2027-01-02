import { PageList } from '@/components/layout/page-list';
import { iconSizes, useAppTheme } from '@/hooks/useAppTheme';
import { useTranslate } from '@tolgee/react';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { NativeIcon } from '@/components/foundation/native-icon';
import DeleteIcon from '@expo/material-symbols/delete.xml';
import { ListItem } from '@/components/foundation/list-item';
import { PageActions } from '@/components/foundation/page-actions';
import AddIcon from '@expo/material-symbols/add.xml';
import TouchableRipple from '@/components/foundation/touchable-ripple';
import {
  deleteExercise as deleteExerciseAction,
  restoreExercise,
  selectExerciseById,
  selectExercises,
  setFilteredExerciseIds as setFilteredExerciseIdsAction,
  updateExercise,
} from '@/store/stored-sessions';
import { RootState, useAppSelector, useAppSelectorWithArg } from '@/store';
import { useDispatch, useStore } from 'react-redux';
import { uuid } from '@liftlog/models/utils/uuid';
import { SwipeRow, type SwipeRowRef } from 'react-native-swipe-list-view';
import { showSnackbar } from '@/store/app';
import { useMountEffect } from '@/hooks/useMountEffect';
import ExerciseFilterer from '@/components/exercises/exercise-filterer';
import { translateExerciseMeta } from '@/utils/exercise-meta';
import { useRouter } from 'expo-router';
import { getExerciseDescriptorEditorHref } from '@/components/exercises/exercise-descriptor-editor';

function ExerciseListItem({ exerciseId, onDelete }: { exerciseId: string; onDelete: () => void }) {
  const { colors } = useAppTheme();
  const { t } = useTranslate();
  const { push } = useRouter();
  const exercise = useAppSelectorWithArg(selectExerciseById, exerciseId);

  const rowRef = useRef<SwipeRowRef>(null);
  useEffect(() => {
    rowRef.current?.closeRowWithoutAnimation();
  }, [exerciseId]);
  if (!exercise) {
    return <View></View>;
  }

  return (
    <SwipeRow disableRightSwipe ref={rowRef} rightActivationValue={-70} rightActionValue={-70} rightOpenValue={-70}>
      <View
        style={{
          alignItems: 'flex-end',
          justifyContent: 'center',
          flex: 1,
        }}
      >
        <TouchableRipple
          onPress={onDelete}
          style={{
            height: '100%',
            width: 70,
            backgroundColor: colors.error,
            justifyContent: 'center',
            alignItems: 'center',
          }}
          testID={`exercise-delete-btn`}
        >
          <NativeIcon icon={DeleteIcon} systemImage="trash" size={iconSizes.large} color={colors.onError} />
        </TouchableRipple>
      </View>
      <ListItem
        title={exercise.name}
        // Important to have a space to ensure they are all the same size
        // Otherwise delete button can show through when there is no desc
        description={exercise.muscles.map((m) => translateExerciseMeta(t, 'muscle', m)).join(', ') || ' '}
        descriptionNumberOfLines={1}
        style={{ backgroundColor: colors.cardBackground }}
        onPress={() => {
          if (!rowRef.current?.isOpen) {
            push(getExerciseDescriptorEditorHref(exerciseId));
          }
        }}
        testID="exercise-row"
      />
    </SwipeRow>
  );
}

export default function ExerciseManager() {
  const dispatch = useDispatch();
  const { t } = useTranslate();
  const { getState } = useStore<RootState>();
  const { push } = useRouter();
  const exercises = useAppSelector(selectExercises);
  const filteredExerciseIds = useAppSelector((s) => s.storedSessions.filteredExerciseIds);
  const setFilteredExerciseIds = (ids: string[]) => {
    dispatch(setFilteredExerciseIdsAction(ids));
  };

  useMountEffect(() => {
    setFilteredExerciseIds(Object.keys(exercises));
  });

  const addExercise = () => {
    const newId = uuid();
    dispatch(
      updateExercise({
        id: newId,
        exercise: {
          name: t('exercise.new_default_name.label'),
          category: '',
          equipment: null,
          force: null,
          instructions: '',
          level: 'beginner',
          mechanic: null,
          muscles: [],
        },
      }),
    );
    setFilteredExerciseIds([newId, ...filteredExerciseIds]);
    push(getExerciseDescriptorEditorHref(newId, { isNew: true }));
  };

  const deleteExercise = (id: string) => {
    const state = getState().storedSessions;
    const isBuiltIn = !!state.builtInExercises[id];
    const savedExercise = state.savedExercises[id];
    const exercise = exercises[id];
    if (!exercise) {
      return;
    }

    setFilteredExerciseIds(filteredExerciseIds.filter((x) => x !== id));
    dispatch(deleteExerciseAction(id));
    // Built-ins are tombstoned, so undo restores the tombstone; user exercises are re-inserted.
    const undoAction =
      isBuiltIn || !savedExercise ? restoreExercise(id) : updateExercise({ id, exercise: savedExercise });
    dispatch(
      showSnackbar({
        text: t('deletion.item_deleted.message', { name: exercise.name }),
        action: t('generic.undo.button'),
        dispatchAction: [undoAction, setFilteredExerciseIdsAction(filteredExerciseIds)],
      }),
    );
  };

  return (
    <PageList
      narrow
      rows="segmented"
      data={filteredExerciseIds}
      estimatedItemSize={64}
      recycleItems
      keyExtractor={(id) => id}
      header={
        <ExerciseFilterer
          exerciseName=""
          onFilteredExerciseIdsChange={setFilteredExerciseIds}
          onSuggestedNewExercise={() => {}}
        />
      }
      renderItem={({ item }) => <ExerciseListItem exerciseId={item} onDelete={() => deleteExercise(item)} />}
      floatingChildren={
        <PageActions
          primary={{
            label: t('exercise.add.button'),
            icon: AddIcon,
            systemImage: 'plus',
            onPress: addExercise,
          }}
        />
      }
    />
  );
}
