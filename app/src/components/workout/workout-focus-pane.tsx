import { ExerciseHistoryList } from '@/components/exercises/exercise-history-list';
import { EditDockSlot } from '@/components/foundation/edit-dock';
import { Reveal } from '@/components/foundation/reveal';
import { PinnedPane } from '@/components/layout/pinned-pane';
import { spacing } from '@/hooks/useAppTheme';
import { useSessionsQuery } from '@/hooks/useSessionsQuery';
import { readExerciseHistory } from '@liftlog/database/sessions';
import { RecordedExercise } from '@liftlog/models/session-models';
import { useTranslate } from '@tolgee/react';
import { type ReactNode } from 'react';
import { View } from 'react-native';

interface WorkoutFocusPaneProps {
  timer: ReactNode;
  /** The exercise whose previous sessions are shown. */
  exercise: RecordedExercise | undefined;
}

export function WorkoutFocusPane({ timer, exercise }: WorkoutFocusPaneProps) {
  const { t } = useTranslate();
  const movementKey = exercise?.movementKey();
  const previousPerformances = useSessionsQuery(
    (db) => (movementKey ? readExerciseHistory(db, movementKey) : []),
    movementKey ?? '',
  );

  return (
    <PinnedPane pinned={<Reveal>{timer}</Reveal>}>
      <EditDockSlot>
        {exercise ? (
          <View key={movementKey} style={{ flex: 1, paddingTop: spacing.sectionGap }}>
            <ExerciseHistoryList
              title={exercise.blueprint.name}
              subtitle={t('workout.previously_completed.label')}
              exercises={previousPerformances ?? []}
            />
          </View>
        ) : undefined}
      </EditDockSlot>
    </PinnedPane>
  );
}
