import { AnyVersionSessionJSON } from '@/models/storage/versions/any';
import { fromOffsetDateTimeJSON, OffsetDateTimeJSON } from '@/models/storage/versions/latest';
import { sessionMigrations } from '@/models/storage/versions/migrations';
import type { JsMigration } from '@/services/js-migrations';
import { and, eq } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const sessionLegacy = sqliteTable('session_legacy', {
  id: text().primaryKey(),
  payload: text({ mode: 'json' }).$type<AnyVersionSessionJSON>().notNull(),
});

const recordedExercise = sqliteTable('recorded_exercise', {
  sessionId: text().notNull(),
  ord: integer().notNull(),
  name: text().notNull(),
  trackPower: integer({ mode: 'boolean' }),
});

const weightedSet = sqliteTable('weighted_set', {
  sessionId: text().notNull(),
  exerciseOrd: integer().notNull(),
  ord: integer().notNull(),
  completedAtMs: integer(),
  power: integer(),
});

const toEpochMs = (time: OffsetDateTimeJSON) => fromOffsetDateTimeJSON(time).toInstant().toEpochMilli();

/**
 * EXPLODE_SESSIONS ran before these columns existed, so sessions logged before relational storage lost their
 * power readings on the way in. Their payloads are still in `session_legacy`. A row is only filled while it
 * still holds the same exercise or the same completed set, so a session edited since keeps what it now says.
 */
export const backfillSessionPower: JsMigration = {
  id: 'BACKFILL_SESSION_POWER',
  after: '0019_session_power',
  run: (tx) => {
    for (const row of tx.select().from(sessionLegacy).all()) {
      sessionMigrations.migrate(row.payload).recordedExercises.forEach((exercise, exerciseOrd) => {
        if (exercise.type !== 'RecordedWeightedExercise') {
          return;
        }
        if (exercise.blueprint.trackPower) {
          tx.update(recordedExercise)
            .set({ trackPower: true })
            .where(
              and(
                eq(recordedExercise.sessionId, row.id),
                eq(recordedExercise.ord, exerciseOrd),
                eq(recordedExercise.name, exercise.blueprint.name),
              ),
            )
            .run();
        }
        exercise.potentialSets.forEach((set, ord) => {
          if (set.set?.power === undefined) {
            return;
          }
          tx.update(weightedSet)
            .set({ power: set.set.power })
            .where(
              and(
                eq(weightedSet.sessionId, row.id),
                eq(weightedSet.exerciseOrd, exerciseOrd),
                eq(weightedSet.ord, ord),
                eq(weightedSet.completedAtMs, toEpochMs(set.set.completionDateTime)),
              ),
            )
            .run();
        });
      });
    }
  },
};
