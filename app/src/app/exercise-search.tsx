import { ExerciseSearchForRequest, ExerciseSearchForSession } from '@/components/exercises/exercise-search';
import { useLocalSearchParams } from 'expo-router';

export default function ExerciseSearchPage() {
  const { requestId, exerciseName, sessionId } = useLocalSearchParams<{
    requestId?: string;
    exerciseName?: string;
    sessionId?: string;
  }>();
  return sessionId ? (
    <ExerciseSearchForSession sessionId={sessionId} />
  ) : (
    <ExerciseSearchForRequest requestId={requestId ?? ''} exerciseName={exerciseName ?? ''} />
  );
}
