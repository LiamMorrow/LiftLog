import { fuzzyMatchScore } from '@/components/exercises/exercise-fuzzy-match';
import type { ExerciseUsage } from '@liftlog/database/sessions';
import { normalizeExerciseName } from '@liftlog/models/blueprint-models';
import { ExerciseDescriptor } from '@liftlog/models/exercise-models';

interface RankOptions {
  searchText?: string;
  muscles?: string[];
  /** Both keyed by normalized name. */
  usage?: Record<string, ExerciseUsage>;
  inSession?: Set<string>;
  /** What usually comes after the last exercise of the workout, by normalized name, likeliest first. */
  likelyNext?: string[];
  /** Ids to list before other exercises never done, best known first. In a search, each counts as done once more. */
  commonIds?: string[];
}

/**
 * The ids of the exercises matching a search, best first. Without a search, what usually comes next leads.
 * Ties keep the order they came in. Of several saved under one name, only the one that says the most about its
 * muscles is listed.
 */
export function rankExercises(
  exercises: Record<string, ExerciseDescriptor>,
  { searchText = '', muscles = [], usage = {}, inSession = new Set(), likelyNext = [], commonIds = [] }: RankOptions,
): string[] {
  const query = searchText.trim();
  const nextPositions = new Map(query ? [] : likelyNext.map((key, position) => [key, position]));
  const commonPositions = new Map(commonIds.map((id, position) => [id, position]));
  const listed = new Map<string, ExerciseDescriptor>();
  for (const exercise of Object.values(exercises)) {
    const key = normalizeExerciseName(exercise.name);
    if (exercise.muscles.length > (listed.get(key)?.muscles.length ?? -1)) {
      listed.set(key, exercise);
    }
  }
  return Object.entries(exercises)
    .flatMap(([id, exercise]) => {
      const key = normalizeExerciseName(exercise.name);
      if (listed.get(key) !== exercise) {
        return [];
      }
      const match = query ? fuzzyMatchScore(query, exercise.name) : 0;
      if (match === null || (muscles.length && !exercise.muscles.some((x) => muscles.includes(x)))) {
        return [];
      }
      const count = usage[key]?.count ?? 0;
      return {
        id,
        inSession: Number(inSession.has(key)),
        next: nextPositions.get(key) ?? nextPositions.size,
        score: query ? match + (Math.min(count, 10) + Number(commonPositions.has(id))) * 0.15 : count,
        last: usage[key]?.lastCompletedAtMs ?? 0,
        common: commonPositions.get(id) ?? commonPositions.size,
      };
    })
    .sort(
      (a, b) =>
        a.inSession - b.inSession || a.next - b.next || b.score - a.score || b.last - a.last || a.common - b.common,
    )
    .map((x) => x.id);
}
