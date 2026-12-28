import { createHash } from 'node:crypto';

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue;
}

export interface Difference {
  /** Has no array indexes, such as `recordedExercises[].blueprint.name`. */
  path: string;
  before: JsonValue | undefined;
  after: JsonValue | undefined;
}

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Leaves out undefined fields, as writing the JSON to a file does. */
export function toJsonObject(value: object): JsonObject {
  return JSON.parse(JSON.stringify(value)) as JsonObject;
}

export function findDifferences(before: JsonValue | undefined, after: JsonValue | undefined, path = ''): Difference[] {
  if (Array.isArray(before) && Array.isArray(after)) {
    const indexes = [...Array(Math.max(before.length, after.length)).keys()];
    return indexes.flatMap((index) => findDifferences(before[index], after[index], `${path}[]`));
  }
  if (isJsonObject(before) && isJsonObject(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    return keys.flatMap((key) => findDifferences(before[key], after[key], path ? `${path}.${key}` : key));
  }
  return before === after ? [] : [{ path, before, after }];
}

/** Two values with the same fields have the same revision, whatever the order of the fields. */
export function getRevision(value: JsonObject): string {
  return createHash('sha256')
    .update(JSON.stringify(sortFields(value)))
    .digest('hex')
    .slice(0, 12);
}

function sortFields(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map(sortFields);
  }
  return isJsonObject(value)
    ? Object.fromEntries(
        Object.entries(value)
          .toSorted(([a], [b]) => (a < b ? -1 : 1))
          .map(([key, field]) => [key, sortFields(field)]),
      )
    : value;
}
