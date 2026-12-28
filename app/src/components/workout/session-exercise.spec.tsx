import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Duration, OffsetDateTime } from '@js-joda/core';
import { SessionUpdater, updateCardioSet } from '@/components/workout/session-exercise';
import { CardioExerciseBlueprint } from '@liftlog/models/blueprint-models';
import { makeCardioSetBlueprint, makeSession } from '@liftlog/models/session-models/__test__/helpers';

vi.mock('expo-router', () => ({ useRouter: vi.fn() }));
vi.mock('@/components/workout/weighted/weighted-exercise', () => ({ default: () => null }));
vi.mock('@/components/workout/cardio/cardio-exercise', () => ({ CardioExercise: () => null }));
vi.mock('@/components/workout/superset-group', () => ({ SupersetBadge: () => null }));
vi.mock('@/components/workout/session-exercise-editor', () => ({ getSessionExerciseEditorHref: vi.fn() }));

const start = OffsetDateTime.parse('2025-04-05T12:00:00Z');
const restBetweenSets = {
  minRest: Duration.ofSeconds(60),
  maxRest: Duration.ofSeconds(90),
  failureRest: Duration.ofSeconds(180),
};

function setup() {
  const set = makeCardioSetBlueprint().with({
    target: { type: 'time', value: Duration.ofMinutes(1) },
    restBetweenSets,
  });
  let session = makeSession([new CardioExerciseBlueprint('Plank', [set, set], '', '')]);
  const updateSession: SessionUpdater = (update) => (session = update(session));
  const advance = (seconds: number) => vi.advanceTimersByTime(seconds * 1000);

  return {
    advance,
    restStartedAfter: () => session.restTimer && Duration.between(start, session.restTimer.startedAt).seconds(),
    startTimer: () => updateSession((s) => s.withCardioTimerStarted(0, 0, OffsetDateTime.now())),
    runTimer: (seconds: number) => {
      for (let i = 0; i < seconds; i++) {
        advance(1);
        updateCardioSet(updateSession, 0, 0, (s) => s.withTimerReanchored(OffsetDateTime.now()));
      }
    },
    stopTimer: () => updateCardioSet(updateSession, 0, 0, (s) => s.withTimerStopped(OffsetDateTime.now())),
    enterDuration: (duration: Duration) => updateCardioSet(updateSession, 0, 0, (s) => s.with({ duration })),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(start.toString()));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('rest after a timed set', () => {
  it('starts when the timer stops', () => {
    const workout = setup();
    workout.startTimer();
    workout.runTimer(75);
    expect(workout.restStartedAfter()).toBeUndefined();

    workout.stopTimer();

    expect(workout.restStartedAfter()).toBe(75);
  });

  it('starts again from the last stop when the timer is resumed', () => {
    const workout = setup();
    workout.startTimer();
    workout.runTimer(30);
    workout.stopTimer();
    workout.advance(60);
    workout.startTimer();
    workout.runTimer(45);
    workout.stopTimer();

    expect(workout.restStartedAfter()).toBe(135);
  });

  it('is left alone when the finished set is corrected', () => {
    const workout = setup();
    workout.startTimer();
    workout.runTimer(75);
    workout.stopTimer();
    workout.advance(20);
    workout.enterDuration(Duration.ofSeconds(70));

    expect(workout.restStartedAfter()).toBe(75);
  });

  it('starts when a duration is typed in instead of timed', () => {
    const workout = setup();
    workout.advance(10);
    workout.enterDuration(Duration.ofMinutes(5));

    expect(workout.restStartedAfter()).toBe(10);
  });
});
