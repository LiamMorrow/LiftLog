import { formatWeight } from '@/utils/format-weight';
import { formatRepsTarget, uniformTarget } from '@liftlog/models/blueprint-models';
import { RecordedExercise, RecordedWeightedExercise, Session } from '@liftlog/models/session-models';
import { shortFormatWeightUnit, Weight } from '@liftlog/models/weight';
import { formatDistance } from '@/utils/distance';
import { formatCardioTarget } from '@/utils/format-cardio-target';
import { formatTimeSpan } from '@/utils/format-time-span';
import { localeDisplayFormatBigNumber } from '@/utils/locale-bignumber';

/**
 * A text rendering of an exercise, for surfaces that summarise a session rather than let you work through it.
 * Sets that repeat collapse into a multiplier -- three identical sets are one fact, not three -- but sets that
 * differ are kept apart, because a pyramid is the interesting thing about a pyramid. A weightless exercise says
 * nothing about weight rather than claiming "0 kg".
 */
export function formatExerciseSummary(
  exercise: RecordedExercise,
  options: { isFilled: boolean; showWeight: boolean; bodyweightLabel: string },
): string {
  if (exercise instanceof RecordedWeightedExercise) {
    const usesBodyweight = exercise.blueprint.resistance === 'bodyweight';
    // An exercise with no load has nothing to say about one.
    const showWeight = options.showWeight && exercise.tracksResistance;
    const label = options.bodyweightLabel;
    return options.isFilled
      ? formatRuns(filledRuns(exercise, showWeight, usesBodyweight, label))
      : formatPlanned(exercise, showWeight, usesBodyweight, label);
  }

  const sets = options.isFilled
    ? exercise.sets.map((set) =>
        [
          set.duration && formatTimeSpan(set.duration),
          set.distance && formatDistance(set.distance),
          set.incline && `${localeDisplayFormatBigNumber(set.incline)} incl`,
          set.resistance && `${localeDisplayFormatBigNumber(set.resistance)} res`,
        ]
          .filter((part) => !!part)
          .join(' '),
      )
    : exercise.sets.map((set) => formatCardioTarget(set.blueprint.target));

  return collapse(sets.filter((set) => set.length > 0)).join(' · ');
}

/** What was done in a workout, as plain text to send to someone. Exercises that were never started are left out. */
export function formatSessionAsText(
  session: Session,
  options: { date: string; bodyweightLabel: string; footer: string },
): string {
  const exercises = session.recordedExercises
    .filter((exercise) => exercise.isStarted)
    .map((exercise) => {
      const sets =
        exercise instanceof RecordedWeightedExercise
          ? formatSetsAsText(exercise, options.bodyweightLabel)
          : formatExerciseSummary(exercise, { ...options, isFilled: true, showWeight: true });
      return sets ? `${exercise.blueprint.name}: ${sets}` : exercise.blueprint.name;
    });
  return [`${session.blueprint.name}\n${options.date}`, exercises.join('\n'), options.footer]
    .filter(Boolean)
    .join('\n\n');
}

/** Every set's reps, grouped by weight: `7/7/8 @ 86 kg, 7/8 @ 35 kg`. */
function formatSetsAsText(exercise: RecordedWeightedExercise, bodyweightLabel: string): string {
  const groups: { weight: string; reps: number[] }[] = [];
  for (const { set, weight } of exercise.potentialSets) {
    if (!set) continue;
    const text = weightAsText(exercise, weight, bodyweightLabel);
    const previous = groups.at(-1);
    if (previous?.weight === text) {
      previous.reps.push(set.repsCompleted);
    } else {
      groups.push({ weight: text, reps: [set.repsCompleted] });
    }
  }
  return groups.map(({ weight, reps }) => reps.join('/') + (weight && ` @ ${weight}`)).join(', ');
}

function weightAsText(exercise: RecordedWeightedExercise, weight: Weight, bodyweightLabel: string): string {
  const usesBodyweight = exercise.blueprint.resistance === 'bodyweight';
  if (!exercise.tracksResistance || weight.value.isZero()) {
    return usesBodyweight ? bodyweightLabel : '';
  }
  const load = `${localeDisplayFormatBigNumber(weight.value)} ${shortFormatWeightUnit(weight.unit)}`;
  return usesBodyweight ? `${bodyweightLabel} ${weight.value.isGreaterThan(0) ? '+' : ''}${load}` : load;
}

/** Kilograms-and-pounds arithmetic is not a thing, so the session's own unit wins. */
export function formatSessionVolume(session: Session): string | undefined {
  let total: Weight | undefined;

  for (const exercise of session.recordedExercises) {
    if (!(exercise instanceof RecordedWeightedExercise)) continue;

    for (const potentialSet of exercise.potentialSets) {
      if (!potentialSet.set) continue;
      const weight = exercise.effectiveWeight(potentialSet, session.bodyweight);
      if (weight.value.isZero()) continue;

      const moved = weight.multipliedBy(potentialSet.set.repsCompleted);
      total = total ? total.plus(moved) : moved;
    }
  }

  return total && formatWeight(total, 0);
}

interface SetRun {
  label: string;
  weight: string;
  count: number;
}

function filledRuns(
  exercise: RecordedWeightedExercise,
  showWeight: boolean,
  usesBodyweight: boolean,
  bodyweightLabel: string,
): SetRun[] {
  return runsOf(
    exercise.potentialSets
      .filter((potentialSet) => potentialSet.set)
      .map((potentialSet) => ({
        label: potentialSet.set!.repsCompleted.toString(),
        weight: weightOf(potentialSet.weight, showWeight, usesBodyweight, bodyweightLabel),
      })),
  );
}

/** The added/assisted load shown against a bodyweight movement: `BW`, `BW +10kg`, `BW -20kg`. */
function bodyweightWeightLabel(weight: Weight, bodyweightLabel: string): string {
  if (weight.value.isZero()) {
    return bodyweightLabel;
  }
  const sign = weight.value.isGreaterThan(0) ? '+' : '';
  return `${bodyweightLabel} ${sign}${formatWeight(weight)}`;
}

/**
 * A plan is a shape, not a log, so it collapses to one line: `sets × reps` when every set shares a target,
 * or the per-set targets spelled out (`12/10/8`) for a pyramid. A rep range shows as `min–max`. The weight,
 * when shown, becomes a range if it steps between sets.
 *
 * Targets come off the sets rather than the blueprint, since a rule that has climbed the reps leaves the
 * plan's numbers behind and the card would otherwise promise a session you are not about to do.
 */
function formatPlanned(
  exercise: RecordedWeightedExercise,
  showWeight: boolean,
  usesBodyweight: boolean,
  bodyweightLabel: string,
): string {
  const sets = exercise.potentialSets;
  const targets = sets.map((_, index) => exercise.repsTargetForSet(index));
  const uniform = uniformTarget(targets.map((reps) => ({ reps })));
  const shape =
    uniform === undefined ? targets.map(formatRepsTarget).join('/') : `${sets.length} × ${formatRepsTarget(uniform)}`;

  if (usesBodyweight) {
    if (!showWeight) {
      return shape;
    }
    const heaviest = Weight.max(...sets.map((set) => set.weight));
    const lightest = Weight.min(...sets.map((set) => set.weight));
    const suffix = heaviest.equals(lightest)
      ? bodyweightWeightLabel(heaviest, bodyweightLabel)
      : `${bodyweightLabel} ${signedWeight(lightest)}–${signedWeight(heaviest)}`;
    return `${shape} @ ${suffix}`;
  }

  const weights = sets.map((set) => set.weight).filter((weight) => !weight.value.isZero());
  if (!showWeight || weights.length === 0) {
    return shape;
  }

  const heaviest = Weight.max(...weights);
  const lightest = Weight.min(...weights);

  // The unit belongs to the range, not to each end of it.
  return heaviest.equals(lightest)
    ? `${shape} @ ${formatWeight(heaviest)}`
    : `${shape} @ ${formatWeight(lightest)}–${formatWeight(heaviest)}`;
}

/** A signed weight for a bodyweight range end: `+10kg`, `-20kg`. */
function signedWeight(weight: Weight): string {
  const sign = weight.value.isGreaterThan(0) ? '+' : '';
  return `${sign}${formatWeight(weight)}`;
}

function weightOf(weight: Weight, showWeight: boolean, usesBodyweight: boolean, bodyweightLabel: string): string {
  if (!showWeight) {
    return '';
  }
  if (usesBodyweight) {
    return bodyweightWeightLabel(weight, bodyweightLabel);
  }
  return !weight.value.isZero() ? formatWeight(weight) : '';
}

function runsOf(sets: { label: string; weight: string }[]): SetRun[] {
  const runs: SetRun[] = [];

  for (const set of sets) {
    const previous = runs.at(-1);
    if (previous && previous.label === set.label && previous.weight === set.weight) {
      previous.count++;
    } else {
      runs.push({ ...set, count: 1 });
    }
  }

  return runs;
}

/** Consecutive runs at one weight share a single "@ weight", so the unit is not repeated down the line. */
function formatRuns(runs: SetRun[]): string {
  const groups: { weight: string; parts: string[] }[] = [];

  for (const run of runs) {
    const part = run.count > 1 ? `${run.count} × ${run.label}` : run.label;
    const previous = groups.at(-1);

    if (previous && previous.weight === run.weight) {
      previous.parts.push(part);
    } else {
      groups.push({ weight: run.weight, parts: [part] });
    }
  }

  return groups
    .map((group) => (group.weight ? `${group.parts.join(', ')} @ ${group.weight}` : group.parts.join(', ')))
    .join(' · ');
}

function collapse(labels: string[]): string[] {
  return runsOf(labels.map((label) => ({ label, weight: '' }))).map((run) =>
    run.count > 1 ? `${run.count} × ${run.label}` : run.label,
  );
}
