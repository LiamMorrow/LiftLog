import { ExerciseHistoryList } from '@/components/exercises/exercise-history-list';
import { SheetHandle } from '@/components/layout/sheet-handle';
import { SideSafeArea } from '@/components/layout/side-safe-area';
import { ExerciseBlueprint, MovementKey } from '@liftlog/models/blueprint-models';
import { readExerciseHistory } from '@liftlog/database/sessions';
import { useSessionsQuery } from '@/hooks/useSessionsQuery';
import { Href } from 'expo-router';

export function getExerciseHistoryHref(blueprint: Pick<ExerciseBlueprint, 'name' | 'type'>): Href {
  return `/exercise-history?name=${encodeURIComponent(blueprint.name)}&type=${blueprint.type}`;
}

export function ExerciseHistory(props: { movementKey: MovementKey; exerciseName: string }) {
  const exercises = useSessionsQuery((db) => readExerciseHistory(db, props.movementKey), props.movementKey) ?? [];

  return (
    <SideSafeArea>
      <SheetHandle />
      <ExerciseHistoryList title={props.exerciseName} exercises={exercises} />
    </SideSafeArea>
  );
}
