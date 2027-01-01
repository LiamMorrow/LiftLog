import { describe, it, expect, beforeEach } from 'vitest';
import { Weight } from '../weight';
import { PotentialSet, RecordedSet, RecordedWeightedExercise } from './recorded-weighted-exercise';
import {
  emptyPotentialSet,
  filledPotentialSet,
  makeRecordedExercise,
  makeWeightedBlueprint,
  tick,
} from './__test__/helpers';
import { IndexOutOfBoundsError } from '../utils/index-out-of-bounds';

describe('RecordedWeightedExercise.withWeight', () => {
  let exercise: RecordedWeightedExercise;
  const light = new Weight(60, 'kilograms');
  const heavy = new Weight(120, 'kilograms');

  beforeEach(() => {
    const t = tick();
    exercise = new RecordedWeightedExercise(
      makeWeightedBlueprint(),
      [
        filledPotentialSet(10, t), // set 0 – completed
        emptyPotentialSet(light), // set 1 – uncompleted
        emptyPotentialSet(light), // set 2 – uncompleted
      ],
      undefined,
    );
  });

  it('thisSet only changes the targeted set', () => {
    const result = exercise.withWeight(1, heavy, 'thisSet');
    expect(result.potentialSets[0]!.weight).toEqual(exercise.potentialSets[0]!.weight);
    expect(result.potentialSets[1]!.weight).toEqual(heavy);
    expect(result.potentialSets[2]!.weight).toEqual(light);
  });

  it('uncompletedSets leaves completed sets alone', () => {
    const originalCompletedWeight = exercise.potentialSets[0]!.weight;
    const result = exercise.withWeight(1, heavy, 'uncompletedSets');
    expect(result.potentialSets[0]!.weight).toEqual(originalCompletedWeight);
    expect(result.potentialSets[1]!.weight).toEqual(heavy);
    expect(result.potentialSets[2]!.weight).toEqual(heavy);
  });

  it('allSets updates every set including completed ones', () => {
    const result = exercise.withWeight(0, heavy, 'allSets');
    expect(result.potentialSets.every((s) => s.weight.equals(heavy))).toBe(true);
  });

  it('withWeightOver puts back sets that fall out of what it applies to', () => {
    const widened = exercise.withWeight(1, heavy, 'allSets');
    const narrowed = widened.withWeightOver(exercise, 1, heavy, 'thisSet');
    expect(narrowed.potentialSets[0]!.weight).toEqual(exercise.potentialSets[0]!.weight);
    expect(narrowed.potentialSets[1]!.weight).toEqual(heavy);
    expect(narrowed.potentialSets[2]!.weight).toEqual(light);
  });

  it('withWeightOver keeps reps recorded since the original', () => {
    const current = exercise.withSet(1, (s) => s.with({ set: exercise.potentialSets[0]!.set }));
    const result = current.withWeightOver(exercise, 1, heavy, 'uncompletedSets');
    expect(result.potentialSets[1]!.set).toEqual(exercise.potentialSets[0]!.set);
    expect(result.potentialSets[2]!.weight).toEqual(heavy);
  });
});

// ─── withNothingCompleted ─────────────────────────────────────────────────────

describe('RecordedWeightedExercise.withNothingCompleted', () => {
  it('clears all recorded sets and notes', () => {
    const bp = makeWeightedBlueprint();
    const t = tick();
    const exercise = new RecordedWeightedExercise(
      bp,
      [filledPotentialSet(10, t), filledPotentialSet(10, t.plusSeconds(30))],
      'some note',
    );

    const result = exercise.withNothingCompleted();

    expect(result.potentialSets.every((s) => s.set === undefined)).toBe(true);
    expect(result.notes).toBeUndefined();
  });

  it('preserves weights after clearing', () => {
    const bp = makeWeightedBlueprint();
    const t = tick();
    const weight = new Weight(80, 'kilograms');
    const exercise = new RecordedWeightedExercise(bp, [filledPotentialSet(10, t, weight)], undefined);

    const result = exercise.withNothingCompleted();
    expect(result.potentialSets[0]!.weight).toEqual(weight);
  });
});

// ─── getSet ───────────────────────────────────────────────────────────────────

describe('RecordedWeightedExercise.getSet', () => {
  it('returns the set at the index', () => {
    const set = emptyPotentialSet(60);
    const exercise = new RecordedWeightedExercise(makeWeightedBlueprint(), [set], undefined);
    expect(exercise.getSet(0)).toBe(set);
  });

  it('throws when the index is out of bounds', () => {
    const exercise = new RecordedWeightedExercise(makeWeightedBlueprint(), [], undefined);
    expect(() => exercise.getSet(0)).toThrow(IndexOutOfBoundsError);
  });
});

// ─── withRepCount ─────────────────────────────────────────────────────────────

describe('RecordedWeightedExercise.withRepCount', () => {
  it.each([0, 8, 10])('preserves completion time when correcting a logged set to %i reps', (reps) => {
    const t = tick();
    const exercise = new RecordedWeightedExercise(makeWeightedBlueprint(), [filledPotentialSet(10, t)], undefined);

    const result = exercise.withRepCount(0, reps, t.plusMinutes(5));

    expect(result.getSet(0).set).toEqual(RecordedSet.of({ repsCompleted: reps, completionDateTime: t }));
  });

  it('records a set with the given reps', () => {
    const t = tick();
    const exercise = new RecordedWeightedExercise(makeWeightedBlueprint(), [emptyPotentialSet(60)], undefined);

    const result = exercise.withRepCount(0, 8, t);

    expect(result.potentialSets[0]!.set).toEqual(RecordedSet.of({ repsCompleted: 8, completionDateTime: t }));
  });

  it('clears the set when reps is undefined', () => {
    const t = tick();
    const exercise = new RecordedWeightedExercise(makeWeightedBlueprint(), [filledPotentialSet(10, t)], undefined);

    const result = exercise.withRepCount(0, undefined, t);

    expect(result.potentialSets[0]!.set).toBeUndefined();
  });
});

// ─── equals ───────────────────────────────────────────────────────────────────

describe('RecordedWeightedExercise.equals', () => {
  const t = tick();
  const base = () => new RecordedWeightedExercise(makeWeightedBlueprint(), [filledPotentialSet(10, t)], 'note');

  it('is false against undefined', () => {
    expect(base().equals(undefined)).toBe(false);
  });

  it('is true against itself', () => {
    const e = base();
    expect(e.equals(e)).toBe(true);
  });

  it('is true for a structurally equal exercise', () => {
    expect(base().equals(base())).toBe(true);
  });

  it('is false when notes differ', () => {
    expect(base().equals(base().with({ notes: 'other' }))).toBe(false);
  });

  it('is false when the number of sets differs', () => {
    expect(base().equals(base().with({ potentialSets: [] }))).toBe(false);
  });
});

// ─── derived properties ───────────────────────────────────────────────────────

describe('RecordedWeightedExercise derived values', () => {
  it('currentSetIndex points at the first uncompleted set', () => {
    const t = tick();
    const exercise = new RecordedWeightedExercise(
      makeWeightedBlueprint(),
      [filledPotentialSet(10, t), emptyPotentialSet(60)],
      undefined,
    );
    expect(exercise.currentSetIndex).toBe(1);
  });

  it('weightsLiftedWith multiplies the weight of each set by the reps completed', () => {
    const t = tick();
    const exercise = new RecordedWeightedExercise(
      makeWeightedBlueprint(),
      [
        filledPotentialSet(5, t, new Weight(100, 'kilograms')),
        filledPotentialSet(3, t, new Weight(50, 'kilograms')),
        emptyPotentialSet(50),
      ],
      undefined,
    );
    expect(exercise.weightsLiftedWith(undefined)).toEqual([
      new Weight(500, 'kilograms'),
      new Weight(150, 'kilograms'),
      new Weight(0, 'kilograms'),
    ]);
  });

  it('duration spans the earliest to latest completion time', () => {
    const first = tick();
    const last = first.plusSeconds(90);
    const exercise = new RecordedWeightedExercise(
      makeWeightedBlueprint(),
      [filledPotentialSet(10, last), filledPotentialSet(10, first)],
      undefined,
    );
    expect(exercise.earliestTime).toEqual(first);
    expect(exercise.latestTime).toEqual(last);
    expect(exercise.duration!.seconds()).toBe(90);
  });

  it('duration is undefined when nothing is recorded', () => {
    const exercise = RecordedWeightedExercise.empty(makeWeightedBlueprint(), 'kilograms');
    expect(exercise.duration).toBeUndefined();
  });

  it('isSuccessForProgressiveOverload requires every set to hit the target reps', () => {
    const t = tick();
    const success = new RecordedWeightedExercise(
      makeWeightedBlueprint(),
      [filledPotentialSet(10, t), filledPotentialSet(11, t)],
      undefined,
    );
    const failure = success.withRepCount(1, 9, t);
    expect(success.isSuccessForProgressiveOverload).toBe(true);
    expect(failure.isSuccessForProgressiveOverload).toBe(false);
  });
});

// ─── bodyweight fold-in ────────────────────────────────────────────────────────

describe('RecordedWeightedExercise bodyweight fold-in', () => {
  const bodyweight = new Weight(80, 'kilograms');

  function bodyweightExercise(addedKg: number, reps = 5) {
    return new RecordedWeightedExercise(
      makeWeightedBlueprint({ name: 'Pull Up', resistance: 'bodyweight' }),
      [filledPotentialSet(reps, tick(), new Weight(addedKg, 'kilograms'))],
      undefined,
    );
  }

  it('effectiveWeight adds the bodyweight to the stored added load', () => {
    const ex = bodyweightExercise(10);
    expect(ex.effectiveWeight(ex.potentialSets[0]!, bodyweight)).toEqual(new Weight(90, 'kilograms'));
  });

  it('effectiveWeight subtracts assistance from the bodyweight', () => {
    const ex = bodyweightExercise(-20);
    expect(ex.effectiveWeight(ex.potentialSets[0]!, bodyweight)).toEqual(new Weight(60, 'kilograms'));
  });

  it('effectiveWeight falls back to only the added weight when bodyweight is unknown', () => {
    const ex = bodyweightExercise(10);
    expect(ex.effectiveWeight(ex.potentialSets[0]!, undefined)).toEqual(new Weight(10, 'kilograms'));
  });

  it('effectiveWeight ignores the bodyweight for a plain weighted exercise', () => {
    const ex = new RecordedWeightedExercise(
      makeWeightedBlueprint({ name: 'Row' }),
      [filledPotentialSet(5, tick(), new Weight(10, 'kilograms'))],
      undefined,
    );
    expect(ex.effectiveWeight(ex.potentialSets[0]!, bodyweight)).toEqual(new Weight(10, 'kilograms'));
  });

  it('weightsLiftedWith folds the bodyweight into every set', () => {
    const ex = bodyweightExercise(10, 5); // (80 + 10) × 5
    expect(ex.weightsLiftedWith(bodyweight)).toEqual([new Weight(450, 'kilograms')]);
  });

  it('maxWeightWith reports the heaviest effective load', () => {
    const ex = bodyweightExercise(10);
    expect(ex.maxWeightWith(bodyweight)).toEqual(new Weight(90, 'kilograms'));
  });

  it('weightsLiftedWith counts only the added weight without a bodyweight', () => {
    const ex = bodyweightExercise(10, 5); // 10 × 5, no bodyweight folded in
    expect(ex.weightsLiftedWith(undefined)).toEqual([new Weight(50, 'kilograms')]);
  });
});

// ─── rep schemes: ranges & pyramids ───────────────────────────────────────────

describe('RecordedWeightedExercise.withCycledRepCount', () => {
  it('fills an empty set to the top of a rep range', () => {
    const bp = makeWeightedBlueprint().with({ repsConfig: { type: 'range', min: 10, max: 12 } });
    const result = RecordedWeightedExercise.empty(bp, 'kilograms').withCycledRepCount(0, tick());
    expect(result.getSet(0).set?.repsCompleted).toBe(12);
  });

  it('fills each set to its own target for a pyramid', () => {
    const bp = makeWeightedBlueprint().with({
      sets: 3,
      repsConfig: {
        type: 'perSet',
        targets: [
          { min: 12, max: 12 },
          { min: 10, max: 10 },
          { min: 8, max: 8 },
        ],
      },
    });
    const exercise = RecordedWeightedExercise.empty(bp, 'kilograms');
    expect(exercise.withCycledRepCount(0, tick()).getSet(0).set?.repsCompleted).toBe(12);
    expect(exercise.withCycledRepCount(2, tick()).getSet(2).set?.repsCompleted).toBe(8);
  });

  it('decrements from the top on repeated taps', () => {
    const bp = makeWeightedBlueprint().with({ repsConfig: { type: 'range', min: 10, max: 12 } });
    const once = RecordedWeightedExercise.empty(bp, 'kilograms').withCycledRepCount(0, tick());
    expect(once.withCycledRepCount(0, tick()).getSet(0).set?.repsCompleted).toBe(11);
  });
});

describe('RecordedWeightedExercise.isSuccessForProgressiveOverload with rep schemes', () => {
  it('requires the top of the range on every set', () => {
    const bp = makeWeightedBlueprint().with({ sets: 2, repsConfig: { type: 'range', min: 10, max: 12 } });
    const topOnAll = makeRecordedExercise(bp, [12, 12]);
    const oneShort = makeRecordedExercise(bp, [12, 11]);
    expect(topOnAll.isSuccessForProgressiveOverload).toBe(true);
    expect(oneShort.isSuccessForProgressiveOverload).toBe(false);
  });

  it("uses each set's own target for a pyramid", () => {
    const bp = makeWeightedBlueprint().with({
      sets: 3,
      repsConfig: {
        type: 'perSet',
        targets: [
          { min: 12, max: 12 },
          { min: 10, max: 10 },
          { min: 8, max: 8 },
        ],
      },
    });
    const t = tick();
    const hit = makeRecordedExercise(bp, [12, 10, 8]);
    const miss = hit.withRepCount(2, 7, t);
    expect(hit.isSuccessForProgressiveOverload).toBe(true);
    expect(miss.isSuccessForProgressiveOverload).toBe(false);
  });
});

// ─── JSON round-trips ─────────────────────────────────────────────────────────

describe('RecordedWeightedExercise JSON', () => {
  it('round-trips through toJSON/fromJSON', () => {
    const t = tick();
    const exercise = new RecordedWeightedExercise(
      makeWeightedBlueprint(),
      [filledPotentialSet(10, t), emptyPotentialSet(60)],
      'a note',
    );

    const restored = RecordedWeightedExercise.fromJSON(exercise.toJSON());

    expect(restored.equals(exercise)).toBe(true);
  });

  it('RecordedSet round-trips and compares by value', () => {
    const t = tick();
    const set = RecordedSet.of({ repsCompleted: 7, completionDateTime: t });
    const restored = RecordedSet.fromJSON(set.toJSON());
    expect(restored.equals(set)).toBe(true);
    expect(set.equals(undefined)).toBe(false);
    expect(set.equals(set)).toBe(true);
    expect(set.equals(RecordedSet.of({ repsCompleted: 8, completionDateTime: t }))).toBe(false);
  });

  it('PotentialSet round-trips and compares by value', () => {
    const t = tick();
    const filled = filledPotentialSet(10, t);
    const empty = emptyPotentialSet(60);
    expect(PotentialSet.fromJSON(filled.toJSON()).equals(filled)).toBe(true);
    expect(PotentialSet.fromJSON(empty.toJSON()).equals(empty)).toBe(true);
    expect(filled.equals(undefined)).toBe(false);
    expect(filled.equals(filled)).toBe(true);
    expect(filled.equals(empty)).toBe(false);
  });
});
