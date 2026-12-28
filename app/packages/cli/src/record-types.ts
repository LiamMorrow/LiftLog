import { ProgramBlueprint } from '@liftlog/models/blueprint-models';
import type { DeviceSyncRecordType } from '@liftlog/models/device-sync-models';
import {
  ExerciseDescriptor,
  fromExerciseDescriptorJSON,
  toExerciseDescriptorJSON,
} from '@liftlog/models/exercise-models';
import { findProgramProblems, findSessionProblems, Problem } from '@liftlog/models/find-problems';
import exerciseSchema from '@liftlog/models/generated/exercise-descriptor.schema.json';
import planSchema from '@liftlog/models/generated/program-blueprint.schema.json';
import workoutSchema from '@liftlog/models/generated/session.schema.json';
import { Session } from '@liftlog/models/session-models';
import type {
  AnyVersionExerciseDescriptorJSON,
  AnyVersionProgramBlueprintJSON,
  AnyVersionSessionJSON,
} from '@liftlog/models/storage/versions/any';
import {
  exerciseDescriptorMigrations,
  programBlueprintMigrations,
  sessionMigrations,
} from '@liftlog/models/storage/versions/migrations';
import { UnsupportedVersionError } from '@liftlog/models/storage/versions/migrations/migrator';
import type { Database } from '@liftlog/database/database';
import { readExercises } from '@liftlog/database/exercises';
import { upsert } from '@liftlog/database/helpers';
import { readActiveProgramId, readProgram, readPrograms, writeProgram } from '@liftlog/database/programs';
import { exercisesSchema, programsSchema } from '@liftlog/database/schema';
import { deleteSession, readSession, readSessions, writeSession } from '@liftlog/database/sessions';
import { readSyncedWorkoutId } from '@liftlog/sync/db/synced-workout';
import Ajv, { AnySchema } from 'ajv';
import { eq } from 'drizzle-orm';
import { findDifferences, JsonObject, toJsonObject } from './json';

export type RecordTypeName = 'workout' | 'plan' | 'exercise';

export interface RecordType {
  syncedType: DeviceSyncRecordType;
  /** The JSON schema of the value. */
  schema: AnySchema;
  readAll(db: Database): Record<string, JsonObject>;
  read(db: Database, id: string): JsonObject | undefined;
  write(tx: Database, id: string, value: JsonObject): void;
  remove(tx: Database, id: string): void;
  /** Upgrades a value that an older version of the CLI saved. */
  toLatestVersion(value: JsonObject): JsonObject;
  /** Throws if the value is not valid, or has fields that LiftLog would not save. */
  parse(id: string, value: JsonObject): JsonObject;
  /** Finds values that are the right type, but that the app would not save, such as negative reps. */
  findProblems(value: JsonObject): Problem[];
  /** The reason why the record can't change right now. */
  findLock(db: Database, id: string, value: JsonObject | null): string | undefined;
  getLabel(value: JsonObject): string;
}

interface RecordTypeOptions<TModel> extends Pick<RecordType, 'syncedType' | 'schema' | 'remove' | 'findLock'> {
  migrate(value: JsonObject): object;
  fromLatestJSON(value: JsonObject): TModel;
  toJSON(model: TModel): object;
  findProblems(model: TModel): Problem[];
  getLabel(model: TModel): string;
  readAll(db: Database): Record<string, TModel>;
  read(db: Database, id: string): TModel | undefined;
  write(tx: Database, id: string, model: TModel): void;
}

const ajv = new Ajv({
  discriminator: true,
  allErrors: true,
  formats: { decimal: /^-?\d+(\.\d+)?$/, date: true, 'date-time': true, duration: true },
});

function createRecordType<TModel>(options: RecordTypeOptions<TModel>): RecordType {
  const { fromLatestJSON, toJSON, syncedType, schema, remove, findLock } = options;
  const validate = ajv.compile(schema);
  const migrate = (value: JsonObject) => toJsonObject(options.migrate(value));
  const migrateUnknownValue = (value: JsonObject) => {
    try {
      return migrate(value);
    } catch (error) {
      throw error instanceof UnsupportedVersionError
        ? error
        : new Error('value has an unknown format', { cause: error });
    }
  };
  const toJsonValue = (model: TModel) => toJsonObject(toJSON(model));
  return {
    syncedType,
    schema,
    remove,
    findLock,
    findProblems: (value) => options.findProblems(fromLatestJSON(value)),
    getLabel: (value) => options.getLabel(fromLatestJSON(value)),
    readAll: (db) =>
      Object.fromEntries(Object.entries(options.readAll(db)).map(([id, model]) => [id, toJsonValue(model)])),
    read: (db, id) => {
      const model = options.read(db, id);
      return model && toJsonValue(model);
    },
    write: (tx, id, value) => options.write(tx, id, fromLatestJSON(value)),
    toLatestVersion: (value) => toJsonValue(fromLatestJSON(migrate(value))),
    parse: (id, value) => {
      const latest = migrateUnknownValue(value);
      if (!validate(latest)) {
        throw new Error(ajv.errorsText(validate.errors, { dataVar: 'value' }));
      }
      if (typeof latest.id === 'string' && latest.id !== id) {
        throw new Error(`value/id must be "${id}"`);
      }
      const saved = toJsonValue(fromLatestJSON(latest));
      const unknownFields = findDifferences(latest, saved).filter((x) => x.before !== null && x.after === undefined);
      if (unknownFields.length) {
        throw new Error(`unknown fields: ${[...new Set(unknownFields.map((x) => x.path))].join(', ')}`);
      }
      return saved;
    },
  };
}

export const recordTypes: Record<RecordTypeName, RecordType> = {
  workout: createRecordType<Session>({
    syncedType: 'sessions',
    schema: workoutSchema,
    migrate: (value) => sessionMigrations.migrate(value as unknown as AnyVersionSessionJSON),
    fromLatestJSON: (value) => Session.fromJSON(value as unknown as Parameters<typeof Session.fromJSON>[0]),
    // The blueprint also has the exercises, which LiftLog reads from `recordedExercises`.
    toJSON: (session) => ({
      ...session.toJSON(),
      blueprint: { name: session.blueprint.name, notes: session.blueprint.notes },
    }),
    readAll: (db) => Object.fromEntries(readSessions(db).sessions.map((x) => [x.id, x])),
    read: readSession,
    write: (tx, _, session) => writeSession(tx, session),
    remove: deleteSession,
    findLock: (db, id) => (readSyncedWorkoutId(db) === id ? 'the workout is still in progress' : undefined),
    findProblems: findSessionProblems,
    getLabel: ({ date, blueprint }) => `${date.toString()} "${blueprint.name}"`,
  }),
  plan: createRecordType<ProgramBlueprint>({
    syncedType: 'programs',
    schema: planSchema,
    migrate: (value) => programBlueprintMigrations.migrate(value as unknown as AnyVersionProgramBlueprintJSON),
    fromLatestJSON: (value) =>
      ProgramBlueprint.fromJSON(value as unknown as Parameters<typeof ProgramBlueprint.fromJSON>[0]),
    toJSON: (plan) => plan.toJSON(),
    readAll: readPrograms,
    read: readProgram,
    write: writeProgram,
    remove: (tx, id) => tx.delete(programsSchema).where(eq(programsSchema.id, id)).run(),
    findLock: (db, id, value) =>
      value === null && readActiveProgramId(db) === id ? 'the active plan cannot be deleted' : undefined,
    findProblems: findProgramProblems,
    getLabel: ({ name }) => `"${name}"`,
  }),
  exercise: createRecordType<ExerciseDescriptor>({
    syncedType: 'exercises',
    schema: exerciseSchema,
    migrate: (value) => exerciseDescriptorMigrations.migrate(value as unknown as AnyVersionExerciseDescriptorJSON),
    fromLatestJSON: (value) =>
      fromExerciseDescriptorJSON(value as unknown as Parameters<typeof fromExerciseDescriptorJSON>[0]),
    toJSON: toExerciseDescriptorJSON,
    readAll: readExercises,
    read: (db, id) => readExercises(db)[id],
    write: (tx, id, exercise) => upsert(tx, exercisesSchema, [{ id, payload: toExerciseDescriptorJSON(exercise) }]),
    remove: (tx, id) => tx.delete(exercisesSchema).where(eq(exercisesSchema.id, id)).run(),
    findLock: () => undefined,
    findProblems: () => [],
    getLabel: ({ name }) => `"${name}"`,
  }),
};

export function isRecordTypeName(name: unknown): name is RecordTypeName {
  return typeof name === 'string' && Object.hasOwn(recordTypes, name);
}
