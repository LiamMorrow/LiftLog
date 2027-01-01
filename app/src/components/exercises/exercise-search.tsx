import { NativeButton } from '@/components/foundation/native-button';
import AddIcon from '@expo/material-symbols/add.xml';
import ExerciseSearchAndFilters from '@/components/exercises/exercise-search-and-filters';
import { commonExerciseIds } from '@/components/exercises/common-exercises';
import { rankExercises } from '@/components/exercises/rank-exercises';
import { PageList } from '@/components/layout/page-list';
import { ExerciseUsage, readExerciseUsage, readLikelyNextExercises } from '@liftlog/database/sessions';
import { useAddExercise } from '@/hooks/useAddExercise';
import { spacing } from '@/hooks/useAppTheme';
import { useFormatDate } from '@/hooks/useFormatDate';
import { useSessionsQuery } from '@/hooks/useSessionsQuery';
import { normalizeExerciseName } from '@liftlog/models/blueprint-models';
import { ExerciseDescriptor, newExerciseDescriptor } from '@liftlog/models/exercise-models';
import { useAppSelector, useAppSelectorWithArg } from '@/store';
import { setExerciseSearchResult } from '@/store/app';
import { selectExercises, selectSession, updateExercise } from '@/store/stored-sessions';
import { uuid } from '@liftlog/models/utils/uuid';
import { Instant, LocalDate } from '@js-joda/core';
import { useTranslate } from '@tolgee/react';
import { Stack, useRouter } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { View } from 'react-native';
import { ListItem } from '@/components/foundation/list-item';
import { useDispatch } from 'react-redux';

interface ExerciseSearchProps {
  exerciseName?: string;
  sessionId?: string;
  onSelect: (exercise: ExerciseDescriptor, usage: ExerciseUsage | undefined) => void;
}

/** Hands the chosen exercise back to the searcher that asked for it. */
export function ExerciseSearchForRequest(props: { requestId: string; exerciseName: string }) {
  const dispatch = useDispatch();
  return (
    <ExerciseSearch
      exerciseName={props.exerciseName}
      onSelect={(exercise) => dispatch(setExerciseSearchResult({ requestId: props.requestId, exercise }))}
    />
  );
}

/** Adds the chosen exercise straight to a workout. */
export function ExerciseSearchForSession({ sessionId }: { sessionId: string }) {
  const addExercise = useAddExercise(sessionId);
  return (
    <ExerciseSearch
      sessionId={sessionId}
      onSelect={(exercise, usage) => addExercise(exercise, usage?.progressionKey)}
    />
  );
}

function ExerciseSearch({ exerciseName = '', sessionId = '', onSelect }: ExerciseSearchProps) {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const { dismiss } = useRouter();
  const formatDate = useFormatDate();
  const savedExercises = useAppSelector(selectExercises);
  const session = useAppSelectorWithArg(selectSession, sessionId);
  const usage = useSessionsQuery(readExerciseUsage, 'exercise-usage') ?? {};
  const lastKey = session?.recordedExercises.at(-1)?.blueprint.movementKey();
  const likelyNext =
    useSessionsQuery((db) => (lastKey ? readLikelyNextExercises(db, lastKey) : []), `likely-next-${lastKey}`) ?? [];
  const [typedText, setTypedText] = useState<string>();
  const [muscles, setMuscles] = useState<string[]>([]);
  const searchText = useDeferredValue(typedText ?? '').trim();

  const savedNames = new Set(Object.values(savedExercises).map((x) => normalizeExerciseName(x.name)));
  const performedOnly = Object.entries(usage).filter(([key]) => !savedNames.has(key));
  const exercises = {
    ...savedExercises,
    ...Object.fromEntries(performedOnly.map(([, { name }]) => [name, newExerciseDescriptor(name)])),
  };
  const inSession = new Set(session?.recordedExercises.map((x) => normalizeExerciseName(x.blueprint.name)));
  const searchedName = normalizeExerciseName(searchText);
  const canCreate = !!searchText && !savedNames.has(searchedName) && !usage[searchedName];

  const describe = (key: string) => {
    const performed = usage[key];
    if (inSession.has(key)) {
      return t('exercise.search.in_workout.label');
    }
    if (!performed) {
      return t('exercise.search.never_done.label');
    }
    const date = LocalDate.ofInstant(Instant.ofEpochMilli(performed.lastCompletedAtMs));
    return t('exercise.search.usage.label', {
      count: performed.count,
      date: formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' }),
    });
  };

  const select = (exercise: ExerciseDescriptor) => {
    onSelect(exercise, usage[normalizeExerciseName(exercise.name)]);
    dismiss();
  };
  const create = () => {
    const exercise = newExerciseDescriptor(searchText, muscles);
    dispatch(updateExercise({ id: uuid(), exercise }));
    select(exercise);
  };

  const exerciseIds = rankExercises(exercises, {
    searchText,
    muscles,
    usage,
    inSession,
    likelyNext,
    commonIds: commonExerciseIds,
  });
  const createButton = canCreate ? (
    <View style={{ paddingTop: spacing[2] }}>
      <NativeButton
        variant="outlined"
        icon={AddIcon}
        systemImage="plus"
        label={t('exercise.create.button', { exercise: searchText })}
        onPress={create}
        testID="create-exercise"
      />
    </View>
  ) : undefined;

  return (
    <>
      <Stack.Screen options={{ title: t(sessionId ? 'exercise.add.title' : 'generic.search.button') }} />
      <PageList
        narrow
        rows="segmented"
        data={exerciseIds}
        keyExtractor={(id) => id}
        keyboardShouldPersistTaps="handled"
        header={
          <ExerciseSearchAndFilters
            autoFocus
            searchText={typedText ?? exerciseName}
            setSearchText={setTypedText}
            muscleFilters={muscles}
            setMuscleFilters={setMuscles}
          />
        }
        footer={exerciseIds.length ? createButton : undefined}
        empty={createButton}
        renderItem={({ item: id }) => {
          const exercise = exercises[id]!;
          return (
            <ListItem
              title={exercise.name}
              description={describe(normalizeExerciseName(exercise.name))}
              onPress={() => select(exercise)}
              testID="exercise-search-result"
            />
          );
        }}
      />
    </>
  );
}
