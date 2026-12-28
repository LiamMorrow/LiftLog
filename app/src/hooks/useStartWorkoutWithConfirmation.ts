import { Session } from '@liftlog/models/session-models';
import { useAppSelector } from '@/store';
import { selectActiveSession } from '@/store/stored-sessions';
import { useStartWorkout } from '@/hooks/useStartWorkout';
import { useConfirmReplaceWorkout } from '@/hooks/useConfirmReplaceWorkout';
import { useRouter } from 'expo-router';

/**
 * Opens a session as the workout in progress, asking first when that would replace a different
 * unfinished one.
 *
 * `onStarted` runs once the session is going ahead, before its screen is opened - after the prompt is
 * confirmed, not when it is raised.
 */
export function useStartWorkoutWithConfirmation({ onStarted }: { onStarted?: (session: Session) => void } = {}) {
  const { push } = useRouter();
  const activeSession = useAppSelector(selectActiveSession);
  const startWorkout = useStartWorkout();
  const confirmReplaceWorkout = useConfirmReplaceWorkout();

  const open = (session: Session) => {
    if (activeSession?.id !== session.id) {
      startWorkout(session);
    }
    onStarted?.(session);
    push('/(tabs)/(session)/session', { withAnchor: true });
  };

  const start = (session: Session) => confirmReplaceWorkout(session, () => open(session));

  return { start };
}
