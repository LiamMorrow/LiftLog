import { findDifferences, JsonValue } from './json';
import type { RecordChange } from './record-changes';
import { recordTypes } from './record-types';

/** Shows a change that is the same in several records once. */
export function describeChanges(changes: RecordChange[]): string {
  const recordsByLine = new Map<string, Set<RecordChange>>();
  for (const change of changes) {
    for (const line of describeChange(change)) {
      recordsByLine.set(line, (recordsByLine.get(line) ?? new Set()).add(change));
    }
  }
  return [...recordsByLine].map(([line, records]) => `${line} (${describeRecords([...records])})`).join('\n');
}

function describeChange({ before, after }: RecordChange): string[] {
  if (!before) {
    return ['added'];
  }
  if (!after) {
    return ['deleted'];
  }
  return findDifferences(before, after).map((x) => `${x.path}: ${toText(x.before)} -> ${toText(x.after)}`);
}

function toText(value: JsonValue | undefined): string {
  return value === undefined ? 'missing' : JSON.stringify(value);
}

function describeRecords(records: RecordChange[]): string {
  const [firstRecord] = records;
  if (records.length > 1 || !firstRecord) {
    return countRecords(records);
  }
  const { type, id, before, after } = firstRecord;
  const value = after ?? before;
  return `${type} ${value ? recordTypes[type].getLabel(value) : ''} ${id}`;
}

export function countRecords(records: Pick<RecordChange, 'type'>[]): string {
  const counts = new Map<string, number>();
  records.forEach(({ type }) => counts.set(type, (counts.get(type) ?? 0) + 1));
  return [...counts].map(([type, count]) => `${count} ${type}${count === 1 ? '' : 's'}`).join(', ');
}
