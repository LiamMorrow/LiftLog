import type { Database } from '@liftlog/database/database';
import { recordChanges, toRecordIds } from '@liftlog/sync/db/device-sync-records';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CliError } from './cli-error';
import { getDataDirectory } from './data-directory';
import { findDifferences, JsonObject } from './json';
import { RecordTypeName, recordTypes } from './record-types';

export interface RecordChange {
  type: RecordTypeName;
  id: string;
  /** Null if the record doesn't exist. */
  before: JsonObject | null;
  after: JsonObject | null;
}

/** Changes that this computer made, which `undo` can revert. */
export interface AppliedChanges {
  path: string;
  changes: RecordChange[];
}

const getHistoryDirectory = () => join(getDataDirectory(), 'history');

export function readLastAppliedChanges(): AppliedChanges | undefined {
  if (!existsSync(getHistoryDirectory())) {
    return undefined;
  }
  const name = readdirSync(getHistoryDirectory()).toSorted().at(-1);
  if (!name) {
    return undefined;
  }
  const path = join(getHistoryDirectory(), name);
  const changes = JSON.parse(readFileSync(path, 'utf8')) as RecordChange[];
  return { path, changes: changes.map(toLatestVersion) };
}

export function deleteAppliedChanges({ path }: AppliedChanges) {
  rmSync(path);
}

/** Call this in the transaction that saves the changes, because changes without this file can't be undone. */
export function writeAppliedChanges(changes: RecordChange[]) {
  mkdirSync(getHistoryDirectory(), { recursive: true, mode: 0o700 });
  writeFileSync(join(getHistoryDirectory(), `${Date.now()}.json`), JSON.stringify(changes), { mode: 0o600 });
}

export function toUndoChanges(changes: RecordChange[]): RecordChange[] {
  return changes.map(({ before, after, ...record }) => ({ ...record, before: after, after: before }));
}

/** Saves every change, or no change if a record is different from `before`. Returns the records as they were saved. */
export function applyChanges(db: Database, changes: RecordChange[], onSaved: (changes: RecordChange[]) => void) {
  db.transaction((tx) => {
    const problems = changes.flatMap((change) => findProblem(tx, change) ?? []);
    if (problems.length) {
      throw new CliError(['Nothing was changed.', ...problems].join('\n'));
    }
    const saved = changes.map((change) => {
      const recordType = recordTypes[change.type];
      if (change.after) {
        recordType.write(tx, change.id, change.after);
      } else {
        recordType.remove(tx, change.id);
      }
      return { ...change, after: recordType.read(tx, change.id) ?? null };
    });
    recordChanges(
      tx,
      changes.flatMap((x) => toRecordIds(recordTypes[x.type].syncedType, [x.id])),
    );
    onSaved(saved);
  });
}

function findProblem(db: Database, { type, id, before, after }: RecordChange): string | undefined {
  const recordType = recordTypes[type];
  const current = recordType.read(db, id) ?? null;
  const lock = recordType.findLock(db, id, after);
  if (lock) {
    return `${type} ${id}: ${lock}`;
  }
  return findDifferences(current, before).length ? `${type} ${id}: changed on one of your devices` : undefined;
}

function toLatestVersion({ type, id, before, after }: RecordChange): RecordChange {
  const recordType = recordTypes[type];
  return {
    type,
    id,
    before: before && recordType.toLatestVersion(before),
    after: after && recordType.toLatestVersion(after),
  };
}
