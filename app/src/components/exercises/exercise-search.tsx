import { NativeButton } from '@/components/foundation/native-button';
import AddIcon from '@expo/material-symbols/add.xml';
import ExerciseFilterer from '@/components/exercises/exercise-filterer';
import { PageList } from '@/components/layout/page-list';
import { spacing } from '@/hooks/useAppTheme';
import { ExerciseDescriptor } from '@liftlog/models/exercise-models';
import { useAppSelector, useAppSelectorWithArg } from '@/store';
import { setExerciseSearchResult } from '@/store/app';
import { selectExerciseById, selectExerciseIds, updateExercise } from '@/store/stored-sessions';
import { uuid } from '@liftlog/models/utils/uuid';
import { useTranslate } from '@tolgee/react';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ListItem } from '@/components/foundation/list-item';
import { useDispatch } from 'react-redux';

export function ExerciseSearch(props: { requestId: string; exerciseName: string }) {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const { dismiss } = useRouter();
  const exerciseIds = useAppSelector(selectExerciseIds);
  const [filteredExerciseIds, setFilteredExerciseIds] = useState(exerciseIds);
  const [suggestedNewExercise, setSuggestedNewExercise] = useState<ExerciseDescriptor | 'NONE'>('NONE');

  const onSelect = (exercise: ExerciseDescriptor) => {
    dispatch(setExerciseSearchResult({ requestId: props.requestId, exercise }));
    dismiss();
  };

  return (
    <>
      <Stack.Screen options={{ title: t('generic.search.button') }} />
      <PageList
        narrow
        fullBleed
        data={filteredExerciseIds}
        keyExtractor={(id) => id}
        header={
          <>
            <ExerciseFilterer
              autoFocus
              exerciseName={props.exerciseName}
              onSuggestedNewExercise={setSuggestedNewExercise}
              onFilteredExerciseIdsChange={setFilteredExerciseIds}
            />
            {suggestedNewExercise !== 'NONE' ? (
              <SuggestedExerciseSearchListItem exercise={suggestedNewExercise} onPress={onSelect} />
            ) : undefined}
          </>
        }
        renderItem={({ item }) => <ExerciseIdSearchListItem exerciseId={item} onPress={onSelect} />}
      />
    </>
  );
}

function ExerciseIdSearchListItem(props: { exerciseId: string; onPress: (exercise: ExerciseDescriptor) => void }) {
  const { t } = useTranslate();
  const exercise = useAppSelectorWithArg(selectExerciseById, props.exerciseId);
  if (!exercise) {
    return <ListItem title={t('exercise.unknown.label')} />;
  }
  return <ListItem title={exercise.name} onPress={() => props.onPress(exercise)} />;
}

function SuggestedExerciseSearchListItem(props: {
  exercise: ExerciseDescriptor;
  onPress: (exercise: ExerciseDescriptor) => void;
}) {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  return (
    <View style={{ padding: spacing.pageHorizontalMargin }}>
      <NativeButton
        variant="outlined"
        icon={AddIcon}
        systemImage="plus"
        label={t('exercise.add_named.button', { name: props.exercise.name })}
        onPress={() => {
          dispatch(updateExercise({ id: uuid(), exercise: props.exercise }));
          props.onPress(props.exercise);
        }}
      />
    </View>
  );
}
