import { CardioExerciseBlueprint, ExerciseBlueprint, WeightedExerciseBlueprint } from '../blueprint-models';
import { RecordedCardioExercise } from './recorded-cardio-exercise';
import { RecordedWeightedExercise } from './recorded-weighted-exercise';
import { RecordedExerciseJSON } from '../storage/versions/latest';
import { WeightUnit } from '../weight';
import { match, P } from 'ts-pattern';

export type RecordedExercise = RecordedCardioExercise | RecordedWeightedExercise;

export function fromRecordedExerciseJSON(json: RecordedExerciseJSON): RecordedExercise {
  return match(json)
    .with({ type: 'RecordedCardioExercise' }, RecordedCardioExercise.fromJSON)
    .with({ type: 'RecordedWeightedExercise' }, RecordedWeightedExercise.fromJSON)
    .exhaustive();
}

export function createEmptyRecordedExercise(blueprint: ExerciseBlueprint, unit: WeightUnit) {
  return match(blueprint)
    .with(P.instanceOf(WeightedExerciseBlueprint), (b) => RecordedWeightedExercise.empty(b, unit))
    .with(P.instanceOf(CardioExerciseBlueprint), (b) => RecordedCardioExercise.empty(b))
    .exhaustive();
}
