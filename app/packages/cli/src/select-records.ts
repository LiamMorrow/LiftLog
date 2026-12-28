import type { LocalDate } from '@js-joda/core';
import type { Database } from '@liftlog/database/database';
import { readActiveProgramId } from '@liftlog/database/programs';
import type {
  ExerciseDescriptorJSON,
  ProgramBlueprintJSON,
  SessionJSON,
} from '@liftlog/models/storage/versions/latest';
import type { ExportedRecord } from './exported-record';
import { getRevision, JsonObject } from './json';
import { RecordTypeName, recordTypes } from './record-types';

export interface RecordFilters {
  id?: string[];
  name?: string;
}

export interface WorkoutFilters extends RecordFilters {
  from?: LocalDate;
  to?: LocalDate;
  exercise?: string;
  latest?: number;
}

export interface PlanFilters extends RecordFilters {
  active?: boolean;
}

export interface ExerciseFilters extends RecordFilters {
  muscle?: string;
}

export type RecordSelection = (db: Database) => ExportedRecord[];

interface StoredRecord<TValue> {
  id: string;
  value: TValue;
}

export function selectWorkouts({ from, to, exercise, latest, ...filters }: WorkoutFilters): RecordSelection {
  return (db) => {
    const workouts = readRecords<SessionJSON>(db, 'workout')
      .filter(({ value }) => !from || value.date >= from.toString())
      .filter(({ value }) => !to || value.date <= to.toString())
      .filter(({ value }) => !exercise || value.recordedExercises.some((x) => includesText(x.blueprint.name, exercise)))
      .filter((x) => matchesFilters(x, x.value.blueprint.name, filters))
      .toSorted((a, b) => a.value.date.localeCompare(b.value.date));
    return toExportedRecords('workout', latest ? workouts.slice(-latest) : workouts);
  };
}

export function selectPlans({ active, ...filters }: PlanFilters): RecordSelection {
  return (db) => {
    const activePlanId = readActiveProgramId(db);
    const plans = readRecords<ProgramBlueprintJSON>(db, 'plan')
      .filter(({ id }) => !active || id === activePlanId)
      .filter((x) => matchesFilters(x, x.value.name, filters));
    return toExportedRecords('plan', plans);
  };
}

export function selectExercises({ muscle, ...filters }: ExerciseFilters): RecordSelection {
  return (db) => {
    const exercises = readRecords<ExerciseDescriptorJSON>(db, 'exercise')
      .filter(({ value }) => !muscle || value.muscles.some((x) => includesText(x, muscle)))
      .filter((x) => matchesFilters(x, x.value.name, filters));
    return toExportedRecords('exercise', exercises);
  };
}

function readRecords<TValue>(db: Database, type: RecordTypeName): StoredRecord<TValue>[] {
  return Object.entries(recordTypes[type].readAll(db))
    .filter(([id, value]) => !recordTypes[type].findLock(db, id, value))
    .map(([id, value]) => ({ id, value: value as unknown as TValue }));
}

function matchesFilters({ id }: StoredRecord<unknown>, recordName: string, { id: ids, name }: RecordFilters): boolean {
  return (!ids || ids.includes(id)) && (!name || includesText(recordName, name));
}

function includesText(text: string, searchText: string): boolean {
  return text.toLowerCase().includes(searchText.toLowerCase());
}

function toExportedRecords(type: RecordTypeName, records: StoredRecord<unknown>[]): ExportedRecord[] {
  return records.map(({ id, value }) => {
    const json = value as JsonObject;
    return { type, id, revision: getRevision(json), value: json };
  });
}
