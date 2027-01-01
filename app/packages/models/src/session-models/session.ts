import {
  CardioExerciseBlueprint,
  ExerciseBlueprint,
  plannedSetsEqual,
  repsTargetsEqual,
  SessionBlueprint,
  WeightedExerciseBlueprint,
} from '../blueprint-models';
import { TemporalComparer } from '../comparers';
import {
  SessionJSON,
  fromLocalDateJSON,
  fromOffsetDateTimeJSON,
  toLocalDateJSON,
  toOffsetDateTimeJSON,
} from '../storage/versions/latest';
import { Weight, WeightUnit } from '../weight';
import { indexed } from '../utils/enumerable';
import { Duration, LocalDate, OffsetDateTime } from '@js-joda/core';
import { match } from 'ts-pattern';
import Enumerable from 'linq';
import { P } from 'ts-pattern';
import { uuid } from '../utils/uuid';
import { equal } from './helpers';
import { RecordedCardioExercise, RecordedCardioExerciseSet } from './recorded-cardio-exercise';
import { RecordedExercise, createEmptyRecordedExercise, fromRecordedExerciseJSON } from './recorded-exercise';
import { PotentialSet, RecordedWeightedExercise } from './recorded-weighted-exercise';
import { RestTimer } from './rest-timer';
import { IndexOutOfBoundsError } from '../utils/index-out-of-bounds';

export const freeformSessionName = 'Freeform Workout';

export const autoFinishWorkoutAfter = Duration.ofHours(3);
export const autoFinishCompletedWorkoutAfter = Duration.ofMinutes(20);

export class Session {
  constructor(
    readonly id: string,
    readonly blueprint: SessionBlueprint,
    readonly recordedExercises: RecordedExercise[],
    readonly date: LocalDate,
    readonly bodyweight: Weight | undefined,
    readonly restTimer: RestTimer | undefined,
    readonly finishedAt?: OffsetDateTime,
    readonly deload: boolean = false,
  ) {}
  get duration(): Duration | undefined {
    return this.lastExercise?.latestTime && this.firstExercise?.earliestTime
      ? Duration.between(this.firstExercise.earliestTime, this.lastExercise.latestTime)
      : undefined;
  }

  static fromJSON(json: SessionJSON): Session {
    return new Session(
      json.id,
      SessionBlueprint.fromJSON({
        ...json.blueprint,
        version: 6,
        exercises: json.recordedExercises.map((x) => x.blueprint),
      }),
      json.recordedExercises.map(fromRecordedExerciseJSON),
      fromLocalDateJSON(json.date),
      json.bodyweight ? Weight.fromJSON(json.bodyweight) : undefined,
      undefined,
      json.finishedAt ? fromOffsetDateTimeJSON(json.finishedAt) : undefined,
      json.deload ?? false,
    );
  }

  static getEmptySession(blueprint: SessionBlueprint, defaultWeightUnit: WeightUnit): Session {
    function getNextExercise(e: ExerciseBlueprint) {
      return match(e)
        .with(
          P.instanceOf(WeightedExerciseBlueprint),
          (we) =>
            new RecordedWeightedExercise(
              we,
              we.plannedSets.map((s) => new PotentialSet(undefined, new Weight(0, defaultWeightUnit), s.reps)),
              undefined,
            ),
        )
        .with(P.instanceOf(CardioExerciseBlueprint), (ce) => RecordedCardioExercise.empty(ce))
        .exhaustive();
    }
    return new Session(
      uuid(),
      blueprint,
      blueprint.exercises.map(getNextExercise),
      LocalDate.now(),
      undefined,
      undefined,
    );
  }

  withNoNilWeights(fallbackWeightUnit: WeightUnit): Session {
    return this.with({
      recordedExercises: this.recordedExercises.map((re) =>
        re instanceof RecordedWeightedExercise
          ? re.with({
              potentialSets: re.potentialSets.map((ps) =>
                ps.with({
                  weight: ps.weight.with({
                    unit: ps.weight.unit === 'nil' ? fallbackWeightUnit : ps.weight.unit,
                  }),
                }),
              ),
            })
          : re,
      ),
    });
  }

  equals(other: Session | undefined): boolean {
    if (!other) {
      return false;
    }

    return (
      this.id === other.id &&
      this.date.equals(other.date) &&
      this.deload === other.deload &&
      equal(this.bodyweight, other.bodyweight) &&
      this.blueprint.equals(other.blueprint) &&
      this.recordedExercises.length === other.recordedExercises.length &&
      this.recordedExercises.every((exercise, index) => exercise.equals(other.recordedExercises[index]))
    );
  }

  with(other: Partial<Session>) {
    return new Session(
      'id' in other ? (other.id ?? this.id) : this.id,
      'blueprint' in other ? (other.blueprint ?? this.blueprint) : this.blueprint,
      'recordedExercises' in other ? (other.recordedExercises ?? this.recordedExercises) : this.recordedExercises,
      'date' in other ? (other.date ?? this.date) : this.date,
      'bodyweight' in other ? other.bodyweight : this.bodyweight,
      'restTimer' in other ? other.restTimer : this.restTimer,
      'finishedAt' in other ? other.finishedAt : this.finishedAt,
      'deload' in other ? (other.deload ?? this.deload) : this.deload,
    );
  }

  /** The blueprint the exercise editor starts from.  */
  exerciseBlueprintToEdit(exerciseIndex: number): ExerciseBlueprint | undefined {
    const exercise = this.recordedExercises[exerciseIndex];
    return this.deload && exercise instanceof RecordedWeightedExercise
      ? blueprintWithPerformedSets(exercise)
      : exercise?.blueprint;
  }

  /**
   * `newBlueprint` is an edit of {@link exerciseBlueprintToEdit}. A deload keeps the plan's set count on its
   * blueprint, because switching back to normal and the deload's captions both read the plan from that blueprint.
   */
  withEditedExercise(exerciseIndex: number, newBlueprint: ExerciseBlueprint, useImperialUnits: boolean): Session {
    // oxlint-disable-next-line typescript/no-this-alias
    let session: Session = this;
    const existingExercise = session.recordedExercises[exerciseIndex];
    if (!existingExercise) {
      throw new IndexOutOfBoundsError(exerciseIndex, session.recordedExercises);
    }
    const storedBlueprint =
      this.deload &&
      existingExercise instanceof RecordedWeightedExercise &&
      newBlueprint.type === 'WeightedExerciseBlueprint'
        ? blueprintWithPlannedSetCount(existingExercise, newBlueprint)
        : newBlueprint;

    session = session.with({
      blueprint: session.blueprint.with({
        exercises: session.blueprint.exercises.with(exerciseIndex, storedBlueprint),
      }),
    });
    if (existingExercise.blueprint.type !== newBlueprint.type) {
      session = session.withExercise(
        exerciseIndex,
        createEmptyRecordedExercise(newBlueprint, useImperialUnits ? 'pounds' : 'kilograms'),
      );
    } else {
      const weightedExistingExercise =
        session.recordedExercises[exerciseIndex]!.type === 'RecordedWeightedExercise'
          ? session.recordedExercises[exerciseIndex]
          : undefined;
      if (weightedExistingExercise) {
        session = session.withExercise(
          exerciseIndex,
          weightedExistingExercise.with({
            blueprint: storedBlueprint as WeightedExerciseBlueprint,
            // A set you already logged was chasing the target it was chasing, so only unrecorded
            // sets take the edited blueprint's targets - and only where the edit actually moved
            // them. A carried target can sit above what the plan asks for, and changing the notes
            // is not a request to hand that back.
            potentialSets: (newBlueprint as WeightedExerciseBlueprint).plannedSets.map((planned, index) => {
              const existing = weightedExistingExercise.potentialSets.at(index);
              if (!existing) {
                return new PotentialSet(undefined, weightedExistingExercise.maxWeight, planned.reps);
              }
              const plannedBefore = weightedExistingExercise.blueprint.repsTargetForSet(index);
              if (existing.set || repsTargetsEqual(planned.reps, plannedBefore)) {
                return existing;
              }
              return existing.with({ target: planned.reps });
            }),
          }),
        );
      }

      const cardioExistingExercise =
        session.recordedExercises[exerciseIndex]!.type === 'RecordedCardioExercise'
          ? session.recordedExercises[exerciseIndex]
          : undefined;

      if (cardioExistingExercise) {
        session = session.withExercise(
          exerciseIndex,
          cardioExistingExercise.with({
            blueprint: newBlueprint as CardioExerciseBlueprint,
            sets: (newBlueprint as CardioExerciseBlueprint).sets.map((set, i) =>
              RecordedCardioExerciseSet.empty(set).with({
                // Basically allows us to use values from set, even if there are more sets now and it would be undefined
                // oxlint-disable-next-line typescript/no-misused-spread
                ...cardioExistingExercise.sets[i],
                blueprint: set,
              }),
            ),
          }),
        );
      }
    }
    return session;
  }

  withAddedExercise(exercise: ExerciseBlueprint, useImperialUnits: boolean): Session {
    return this.with({
      blueprint: this.blueprint.with({
        exercises: this.blueprint.exercises.concat(exercise),
      }),
      recordedExercises: this.recordedExercises.concat(
        createEmptyRecordedExercise(exercise, useImperialUnits ? 'pounds' : 'kilograms'),
      ),
    });
  }

  withUpdatedDate(date: LocalDate): Session {
    const originalDate = this.date;
    const newDate = date;

    // Gather all unique, non-null completion dates from all sets
    const allCompletionDates = this.recordedExercises
      .flatMap((re) =>
        re.type === 'RecordedWeightedExercise'
          ? re.potentialSets.map((ps) => ps.set?.completionDateTime?.toLocalDate())
          : re.sets.map((s) => s.completionDateTime?.toLocalDate()),
      )
      .filter((d): d is LocalDate => d !== undefined);

    // If all sets have the same completion date, use absolute date
    const useAbsoluteDate =
      allCompletionDates.length > 0 && new Set(allCompletionDates.map((d) => d.toString())).size === 1;

    function getAdjustedDate(setDate: LocalDate): LocalDate {
      if (useAbsoluteDate) {
        return newDate;
      }
      // Maintain relative offset if sets cross midnight
      const dayOffset = setDate.toEpochDay() - originalDate.toEpochDay();
      return newDate.plusDays(dayOffset);
    }

    // Update all sets' completionDateTime
    const newExercises = this.recordedExercises.map((re) => {
      if (re.type === 'RecordedWeightedExercise') {
        return re.withAllSets((ps) => {
          if (ps.set && ps.set.completionDateTime) {
            const setDate = ps.set.completionDateTime.toLocalDate();
            return ps.with({
              set: ps.set.with({
                completionDateTime: ps.set.completionDateTime
                  .toLocalTime()
                  .atDate(getAdjustedDate(setDate))
                  .atOffset(ps.set.completionDateTime.offset()),
              }),
            });
          }
          return ps;
        });
      } else {
        return re.withAllSets((set) => {
          if (set && set.completionDateTime) {
            const setDate = set.completionDateTime.toLocalDate();
            return set.with({
              completionDateTime: set.completionDateTime
                .toLocalTime()
                .atDate(getAdjustedDate(setDate))
                .atOffset(set.completionDateTime.offset()),
            });
          }
          return set;
        });
      }
    });

    return this.with({
      recordedExercises: newExercises,
      date,
    });
  }

  withNothingCompleted(): Session {
    return this.with({
      recordedExercises: this.recordedExercises.map((re) => re.withNothingCompleted()),
    });
  }

  // TODO we should update the rest timer time when we call this
  withCycledExerciseReps(exerciseIndex: number, setIndex: number, time: OffsetDateTime): Session {
    const weightedRecorded = this.recordedExercises[exerciseIndex];
    if (!weightedRecorded) {
      throw new IndexOutOfBoundsError(exerciseIndex, this.recordedExercises);
    }
    if (weightedRecorded.type !== 'RecordedWeightedExercise') {
      return this;
    }
    let newDate = this.date;
    if (!this.isStarted) {
      newDate = time.toLocalDate();
    }
    return this.with({
      date: newDate,
      recordedExercises: this.recordedExercises.with(
        exerciseIndex,
        weightedRecorded.withCycledRepCount(setIndex, time),
      ),
    });
  }

  withExercise(exerciseIndex: number, exercise: RecordedExercise): Session {
    return this.with({
      recordedExercises: this.recordedExercises.with(exerciseIndex, exercise),
      blueprint: this.blueprint.with({
        exercises: this.blueprint.exercises.with(exerciseIndex, exercise.blueprint),
      }),
    });
  }

  hasSameLatestCompletion(other: Session): boolean {
    const mine = this.lastExercise?.latestTime;
    const theirs = other.lastExercise?.latestTime;
    return mine && theirs ? mine.isEqual(theirs) : mine === theirs;
  }

  withRemovedExercise(exerciseIndex: number): Session {
    return this.with({
      recordedExercises: this.recordedExercises.toSpliced(exerciseIndex, 1),
      blueprint: this.blueprint.with({
        exercises: this.blueprint.exercises.toSpliced(exerciseIndex, 1),
      }),
    });
  }

  withInsertedExercise(exerciseIndex: number, exercise: RecordedExercise): Session {
    return this.with({
      recordedExercises: this.recordedExercises.toSpliced(exerciseIndex, 0, exercise),
      blueprint: this.blueprint.with({
        exercises: this.blueprint.exercises.toSpliced(exerciseIndex, 0, exercise.blueprint),
      }),
    });
  }

  withExerciseMovedUp(exerciseIndex: number): Session {
    return this.withExerciseMoved(exerciseIndex, exerciseIndex - 1);
  }

  withExerciseMovedDown(exerciseIndex: number): Session {
    return this.withExerciseMoved(exerciseIndex, exerciseIndex + 1);
  }

  withExerciseMoved(exerciseIndex: number, newIndex: number): Session {
    if (
      exerciseIndex < 0 ||
      exerciseIndex >= this.recordedExercises.length ||
      newIndex < 0 ||
      newIndex >= this.recordedExercises.length ||
      exerciseIndex === newIndex
    ) {
      return this;
    }
    // Remove first, then re-insert at the target index: since removal shifts nothing before it,
    // inserting at newIndex lands the item at its final position for moves in either direction.
    const move = <T>(items: T[]): T[] =>
      items.toSpliced(exerciseIndex, 1).toSpliced(newIndex, 0, items[exerciseIndex]!);
    return this.with({
      recordedExercises: move(this.recordedExercises),
      blueprint: this.blueprint.with({
        exercises: move(this.blueprint.exercises),
      }),
    });
  }

  toJSON(): SessionJSON {
    return {
      version: 7,
      blueprint: this.blueprint.toJSON(),
      bodyweight: this.bodyweight?.toJSON(),
      date: toLocalDateJSON(this.date),
      id: this.id,
      recordedExercises: this.recordedExercises.map((x) => x.toJSON()),
      finishedAt: this.finishedAt ? toOffsetDateTimeJSON(this.finishedAt) : undefined,
      deload: this.deload || undefined,
    };
  }

  static freeformSession(date: LocalDate, bodyweight: Weight | undefined): Session {
    return EmptySession.with({
      id: uuid(),
      date: date,
      bodyweight,
      blueprint: EmptySession.blueprint.with({ name: freeformSessionName }),
    });
  }

  withName(name: string): Session {
    return this.with({ blueprint: this.blueprint.with({ name }) });
  }

  totalWeightLifted(mixedUnit: WeightUnit): Weight {
    const weights = this.recordedExercises.flatMap((exercise) =>
      exercise instanceof RecordedWeightedExercise ? exercise.weightsLiftedWith(this.bodyweight) : [],
    );
    return Weight.sum(weights, mixedUnit);
  }

  get isComplete() {
    return this.recordedExercises.every((x) => x.isComplete);
  }

  get isStarted(): boolean {
    return this.recordedExercises.some((x) => x.isStarted);
  }

  get startedAt(): OffsetDateTime | undefined {
    return this.recordedExercises
      .map((x) => x.earliestTime)
      .filter((x) => x !== undefined)
      .sort(TemporalComparer)
      .at(0);
  }

  get completedSetCount(): number {
    return this.recordedExercises.reduce((total, x) => total + x.completedSetCount, 0);
  }

  get runningCardioSet():
    | { exerciseIndex: number; setIndex: number; exercise: RecordedCardioExercise; set: RecordedCardioExerciseSet }
    | undefined {
    for (const [exerciseIndex, exercise] of this.recordedExercises.entries()) {
      if (!(exercise instanceof RecordedCardioExercise)) {
        continue;
      }
      const setIndex = exercise.sets.findIndex((set) => set.isTimerRunning);
      const set = exercise.sets[setIndex];
      if (set) {
        return { exerciseIndex, setIndex, exercise, set };
      }
    }
    return undefined;
  }

  cardioSetAt(exerciseIndex: number, setIndex: number): RecordedCardioExerciseSet | undefined {
    const exercise = this.recordedExercises[exerciseIndex];
    return exercise instanceof RecordedCardioExercise ? exercise.sets[setIndex] : undefined;
  }

  withCardioSet(
    exerciseIndex: number,
    setIndex: number,
    update: (set: RecordedCardioExerciseSet) => RecordedCardioExerciseSet,
    now: OffsetDateTime,
  ): Session {
    const exercise = this.recordedExercises[exerciseIndex];
    if (!(exercise instanceof RecordedCardioExercise)) {
      return this;
    }
    return this.withExercise(
      exerciseIndex,
      exercise.withSet(setIndex, (set) => update(set).withCompletionTimeIfCompleted(now)),
    );
  }

  /** Only one cardio clock runs at a time, so whatever another set had going is banked first. */
  withCardioTimerStarted(exerciseIndex: number, setIndex: number, now: OffsetDateTime): Session {
    const running = this.runningCardioSet;
    const banked = running
      ? this.withExercise(
          running.exerciseIndex,
          running.exercise.withAllSets((set) =>
            set.isTimerRunning ? set.withTimerStopped(now).withCompletionTimeIfCompleted(now) : set,
          ),
        )
      : this;

    const exercise = banked.recordedExercises[exerciseIndex];
    if (!(exercise instanceof RecordedCardioExercise)) {
      return banked;
    }
    return banked.withExercise(
      exerciseIndex,
      exercise.withSet(setIndex, (set) => set.withTimerStarted(now)),
    );
  }

  get nextExercise(): RecordedExercise | undefined {
    const recordedExercises = this.recordedExercises;
    const cardioExerciseWithRunningTimer = this.runningCardioSet?.exercise;
    if (cardioExerciseWithRunningTimer) {
      return cardioExerciseWithRunningTimer;
    }
    const latestExerciseIndex = Enumerable.from(recordedExercises)
      .select(indexed)
      .where((x) => x.item.isStarted)
      .orderByDescending(({ item }) => item.latestTime, TemporalComparer)
      .select((x) => x.index)
      .firstOrDefault(-1);

    const latestExerciseSupersetsWithNext = match(latestExerciseIndex)
      .with(-1, () => false)
      .with(recordedExercises.length - 1, () => false) // can never superset with next if its the last exercise
      .otherwise(
        (i) =>
          recordedExercises[i] instanceof RecordedWeightedExercise && recordedExercises[i].blueprint.supersetWithNext,
      );

    const latestExerciseSupersetsWithPrevious = match(latestExerciseIndex)
      .with(P.union(-1, 0), () => false)
      .otherwise((i) => {
        const prevIndex = i - 1;
        return (
          recordedExercises[prevIndex] instanceof RecordedWeightedExercise &&
          recordedExercises[prevIndex].blueprint.supersetWithNext
        );
      });

    if (latestExerciseSupersetsWithNext && !recordedExercises[latestExerciseIndex + 1]?.isComplete) {
      return recordedExercises[latestExerciseIndex + 1];
    }

    // loop back to the original exercise in the case of a superset chain
    if (latestExerciseSupersetsWithPrevious) {
      let indexToJumpBackTo = latestExerciseIndex - 1;
      while (
        indexToJumpBackTo >= 0 &&
        recordedExercises[indexToJumpBackTo] instanceof RecordedWeightedExercise &&
        (recordedExercises[indexToJumpBackTo]!.blueprint as WeightedExerciseBlueprint).supersetWithNext
      ) {
        indexToJumpBackTo--;
      }
      // We are now at an exercise which is not supersetting with the next,
      // so jump forward to the next exercise
      indexToJumpBackTo++;
      // Now jump to the first exercise which has remaining sets in the chain
      while (indexToJumpBackTo < recordedExercises.length && recordedExercises[indexToJumpBackTo]!.isComplete) {
        indexToJumpBackTo++;
      }

      if (indexToJumpBackTo < recordedExercises.length) {
        return recordedExercises[indexToJumpBackTo];
      }
    }

    let result: RecordedExercise | undefined = undefined;
    let maxEpochSecond = Number.MIN_VALUE;

    for (const recordedExercise of recordedExercises) {
      if (!recordedExercise.isComplete) {
        const latestTime = recordedExercise.latestTime;
        const epochSecond = latestTime?.toEpochSecond() ?? Number.MIN_VALUE;

        if (epochSecond > maxEpochSecond || !result) {
          maxEpochSecond = epochSecond;
          result = recordedExercise;
        }
      }
    }
    return result;
  }

  get lastSetFailed(): boolean {
    return this.lastExercise?.lastSetFailed ?? false;
  }

  withRestTimerAt(time: OffsetDateTime | undefined): Session {
    return this.with({ restTimer: time ? new RestTimer(time) : undefined });
  }

  get restTimerEndTime(): OffsetDateTime | undefined {
    if (!this.restTimer || this.restTimer.isPaused || this.runningCardioSet || !this.nextExercise) {
      return undefined;
    }
    const restBetweenSets = match(this.lastExercise)
      .with(P.instanceOf(RecordedWeightedExercise), (exercise) => exercise.blueprint.restBetweenSets)
      .with(P.instanceOf(RecordedCardioExercise), (exercise) => exercise.lastCompletedSet?.blueprint.restBetweenSets)
      .otherwise(() => undefined);
    if (!restBetweenSets) {
      return undefined;
    }

    const rest = this.lastSetFailed ? restBetweenSets.failureRest : restBetweenSets.minRest;
    return rest.equals(Duration.ZERO) ? undefined : this.restTimer.startedAt.plus(rest);
  }

  get lastExercise(): RecordedExercise | undefined {
    return Enumerable.from(this.recordedExercises)
      .where((x) => x.isStarted)
      .defaultIfEmpty(undefined)
      .maxBy((x) => x.latestTime?.toInstant().toEpochMilli());
  }

  get autoFinishAt(): OffsetDateTime | undefined {
    if (this.runningCardioSet) {
      return undefined;
    }
    return this.recordedExercises
      .map((x) => (x instanceof RecordedCardioExercise ? x.latestEndTime : x.latestTime))
      .filter((x) => x !== undefined)
      .sort(TemporalComparer)
      .at(-1)
      ?.plus(this.isComplete ? autoFinishCompletedWorkoutAfter : autoFinishWorkoutAfter);
  }

  isDueToAutoFinishAt(now: OffsetDateTime): boolean {
    const autoFinishAt = this.autoFinishAt;
    return autoFinishAt !== undefined && !now.isBefore(autoFinishAt);
  }

  finishedAsOf(now: OffsetDateTime): Session {
    if (this.finishedAt) {
      return this;
    }
    return this.with({ finishedAt: this.isDueToAutoFinishAt(now) ? (this.lastExercise?.latestTime ?? now) : now });
  }

  get latestWeightedExercise(): RecordedWeightedExercise | undefined {
    return Enumerable.from(this.recordedExercises)
      .where((x) => x.isStarted)
      .where((x) => x instanceof RecordedWeightedExercise)
      .defaultIfEmpty(undefined)
      .maxBy((x) => x.latestTime?.toInstant().toEpochMilli());
  }

  get firstExercise(): RecordedExercise | undefined {
    return Enumerable.from(this.recordedExercises)
      .where((x) => x.isStarted)
      .defaultIfEmpty(undefined)
      .minBy((x) => x.latestTime?.toInstant().toEpochMilli());
  }

  get isFreeform(): boolean {
    return this.blueprint.name === freeformSessionName;
  }
}

function blueprintWithPerformedSets(exercise: RecordedWeightedExercise): WeightedExerciseBlueprint {
  return exercise.blueprint.withSets(exercise.potentialSets.length);
}

/**
 * Keeps the plan's set count on `edited`. When the reps the editor showed were changed, the plan's other sets take
 * the edited reps too.
 */
function blueprintWithPlannedSetCount(
  exercise: RecordedWeightedExercise,
  edited: WeightedExerciseBlueprint,
): WeightedExerciseBlueprint {
  const planned = exercise.blueprint.plannedSets;
  const shownCount = Math.min(exercise.potentialSets.length, edited.plannedSets.length);
  const repsEdited = !plannedSetsEqual(
    edited.plannedSets.slice(0, shownCount),
    blueprintWithPerformedSets(exercise).plannedSets.slice(0, shownCount),
  );
  return edited.with({ plannedSets: repsEdited ? edited.withSets(planned.length).plannedSets : planned });
}

export const EmptySession: Session = new Session(
  '00000000-0000-0000-0000-000000000000',
  new SessionBlueprint('', [], ''),
  [],
  LocalDate.MIN,
  undefined,
  undefined,
);
