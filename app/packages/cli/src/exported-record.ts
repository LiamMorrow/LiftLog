import type { Database } from '@liftlog/database/database';
import type { Problem } from '@liftlog/models/find-problems';
import { CliError } from './cli-error';
import { getRevision, isJsonObject, JsonObject } from './json';
import type { RecordChange } from './record-changes';
import { isRecordTypeName, RecordType, RecordTypeName, recordTypes } from './record-types';

const MaxShownProblems = 20;

/** The format that `get` prints and `apply` reads. */
export interface ExportedRecord {
  type: RecordTypeName;
  id: string;
  /** Identifies the value at the time of the export. Without a revision, `apply` overwrites the current value. */
  revision?: string;
  /** Null deletes the record. */
  value: JsonObject | null;
}

/** Reads a JSON array of records, or one record on each line. Leaves out records that don't change. */
export function readRecordChanges(db: Database, text: string): RecordChange[] {
  const changes = new Map<string, RecordChange>();
  const problems: string[] = [];
  const readChange = (label: string, parse: () => unknown) => {
    try {
      const record = toExportedRecord(parse());
      const key = `${record.type} ${record.id}`;
      if (changes.has(key)) {
        throw new Error(`${key} is in the file more than once`);
      }
      const change = toRecordChange(db, record);
      if (change) {
        changes.set(key, change);
      }
    } catch (error) {
      problems.push(`${label}: ${toMessage(error)}`);
    }
  };

  if (text.trimStart().startsWith('[')) {
    parseArray(text).forEach((record, index) => readChange(`Record ${index + 1}`, () => record));
  } else {
    text.split('\n').forEach((line, index) => {
      if (line.trim()) {
        readChange(`Line ${index + 1}`, () => JSON.parse(line));
      }
    });
  }

  if (problems.length) {
    const hiddenCount = problems.length - MaxShownProblems;
    const hidden = hiddenCount > 0 ? [`${hiddenCount} more records have problems.`] : [];
    throw new CliError(['Nothing was changed.', ...problems.slice(0, MaxShownProblems), ...hidden].join('\n'));
  }
  return [...changes.values()];
}

function parseArray(text: string): unknown[] {
  try {
    return JSON.parse(text) as unknown[];
  } catch (error) {
    throw new CliError(`Nothing was changed.\nThe file is not valid JSON: ${toMessage(error)}`);
  }
}

function toExportedRecord(record: unknown): ExportedRecord {
  if (!isJsonObject(record) || !isRecordTypeName(record.type) || typeof record.id !== 'string' || !record.id) {
    throw new Error('expected {"type": "workout", "id": "...", "value": {...}}');
  }
  const { type, id, revision, value } = record;
  if (value !== null && !isJsonObject(value)) {
    throw new Error('the value has to be an object, or null to delete the record');
  }
  if (revision !== undefined && typeof revision !== 'string') {
    throw new Error('the revision has to be the text that get printed');
  }
  return { type, id, value, ...(revision === undefined ? {} : { revision }) };
}

function toRecordChange(db: Database, { type, id, revision, value }: ExportedRecord): RecordChange | undefined {
  const recordType = recordTypes[type];
  const after = value && recordType.parse(id, value);
  const before = recordType.read(db, id) ?? null;
  const currentRevision = before && getRevision(before);
  const editedRevision = after && getRevision(after);
  const isUnedited = revision !== undefined && editedRevision === revision;
  if (isUnedited || editedRevision === currentRevision) {
    return undefined;
  }
  if (revision !== undefined && revision !== currentRevision) {
    throw new Error(
      `${type} ${id} was ${before ? 'changed' : 'deleted'} after you exported it. Export it again to edit the latest version`,
    );
  }
  const lock = recordType.findLock(db, id, after);
  if (lock) {
    throw new Error(lock);
  }
  const problems = findNewProblems(recordType, before, after);
  if (problems.length) {
    throw new Error(problems.map(({ path, message }) => `${path} ${message}`).join(', '));
  }
  return { type, id, before, after };
}

/** A record that already has a problem can still be edited. */
function findNewProblems(recordType: RecordType, before: JsonObject | null, after: JsonObject | null): Problem[] {
  const toProblemKey = ({ path, message }: Problem) => `${path.replace(/\[\d+\]/g, '[]')} ${message}`;
  const existingProblems = new Set((before ? recordType.findProblems(before) : []).map(toProblemKey));
  return (after ? recordType.findProblems(after) : []).filter((x) => !existingProblems.has(toProblemKey(x)));
}

function toMessage(error: unknown): string {
  const [firstLine] = (error instanceof Error ? error.message : String(error)).split('\n');
  return firstLine ?? '';
}
