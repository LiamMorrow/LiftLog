import { AppText } from '@/components/foundation/app-text';
import { ExerciseHistoryList } from '@/components/exercises/exercise-history-list';
import { SheetHandle } from '@/components/layout/sheet-handle';
import { spacing } from '@/hooks/useAppTheme';
import { ExerciseBlueprint, MovementKey } from '@liftlog/models/blueprint-models';
import { readExerciseHistory } from '@liftlog/database/sessions';
import { useSessionsQuery } from '@/hooks/useSessionsQuery';
import { Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export function getExerciseHistoryHref(blueprint: Pick<ExerciseBlueprint, 'name' | 'type'>): Href {
  return `/exercise-history?name=${encodeURIComponent(blueprint.name)}&type=${blueprint.type}`;
}

export function ExerciseHistory(props: { movementKey: MovementKey; exerciseName: string }) {
  const exercises = useSessionsQuery((db) => readExerciseHistory(db, props.movementKey), props.movementKey) ?? [];

  return (
    <SafeAreaView edges={{ left: 'additive', right: 'additive', top: 'off', bottom: 'off' }} style={{ flex: 1 }}>
      <SheetHandle />
      <AppText variant="titleLarge" numberOfLines={1} style={{ paddingHorizontal: spacing.pageHorizontalMargin }}>
        {props.exerciseName}
      </AppText>
      <ExerciseHistoryList
        exercises={exercises}
        contentContainerStyle={{
          paddingHorizontal: spacing.pageHorizontalMargin,
          paddingTop: spacing[2],
          paddingBottom: spacing[8],
        }}
      />
    </SafeAreaView>
  );
}
