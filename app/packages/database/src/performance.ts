import type { MovementKey, ProgressionKey, Resistance } from '@liftlog/models/blueprint-models';

/**
 * One exercise's completed sets in one session. The SQL form is the summary
 * stored on `recorded_exercise`.
 */
export interface Performance {
  sessionId: string;
  exerciseOrd: number;
  exerciseName: string;
  movementKey: MovementKey;
  progressionKey: ProgressionKey;
  resistance: Resistance;
  topWeightKg: number;
  /** The lightest set, so "most reps at" this weight means every rep was at it or heavier. */
  workingWeightKg: number;
  totalReps: number;
  bestSetReps: number;
  /** Only an externally loaded lift has one. */
  oneRepMaxKg: number | null;
}
