import { ExerciseDescriptorJSON } from './storage/versions/latest';

export interface ExerciseDescriptor {
  name: string;
  force: string | null;
  level: string;
  mechanic: string | null;
  equipment: string | null;
  muscles: string[];
  secondaryMuscles?: string[];
  instructions: string;
  category: string;
}

export function newExerciseDescriptor(name: string, muscles: string[] = []): ExerciseDescriptor {
  return { name, muscles, category: '', equipment: null, force: null, instructions: '', level: '', mechanic: '' };
}

export function fromExerciseDescriptorJSON(json: ExerciseDescriptorJSON): ExerciseDescriptor {
  return { ...json };
}

export function toExerciseDescriptorJSON(value: ExerciseDescriptor): ExerciseDescriptorJSON {
  return {
    ...value,
  };
}
