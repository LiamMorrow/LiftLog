import { useHasTwoPanes } from '@/hooks/useWindowLayout';
import { useRouter } from 'expo-router';

export function useOpenExerciseStats() {
  const { dismissTo, push } = useRouter();
  const hasTwoPanes = useHasTwoPanes();

  return (exerciseName: string) => {
    if (hasTwoPanes) {
      dismissTo({ pathname: '/stats', params: { exerciseName } });
    } else {
      push({ pathname: '/stats/expanded-weighted-exercise', params: { exerciseName } });
    }
  };
}
