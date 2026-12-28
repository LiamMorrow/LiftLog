import { normalizeExerciseName } from './blueprint-models';
import { ExerciseDescriptor } from './exercise-models';

export type DescriptorIndex = Map<string, { id: string; descriptor: ExerciseDescriptor }>;

export function getExerciseNameKey(name: string) {
  return normalizeExerciseName(name.replace(/[^\p{L}\p{N}]+/gu, ' '));
}

export function indexDescriptorsByName(exercises: Record<string, ExerciseDescriptor>): DescriptorIndex {
  const index: DescriptorIndex = new Map();
  for (const [id, descriptor] of Object.entries(exercises)) {
    for (const key of [descriptor.name, id, `${descriptor.name}s`, `${descriptor.name}es`].map(getExerciseNameKey)) {
      if (!index.get(key)?.descriptor.muscles.length) {
        index.set(key, { id, descriptor });
      }
    }
  }
  return index;
}

export function findDescriptorByName(index: DescriptorIndex, name: string) {
  return index.get(getExerciseNameKey(name));
}
