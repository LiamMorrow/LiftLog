import { CliError } from '../cli-error';
import { countRecords } from '../describe-changes';
import {
  AppliedChanges,
  applyChanges,
  deleteAppliedChanges,
  readLastAppliedChanges,
  toUndoChanges,
} from '../record-changes';
import { sendChanges, withSyncedDevice } from '../synced-device';

export async function undo() {
  const lastApplied = readLastAppliedChanges();
  if (!lastApplied) {
    throw new CliError('There is nothing to undo.');
  }
  console.log(await undoChanges(lastApplied));
}

/** Returns a description of what was reverted. */
export async function undoChanges(lastApplied: AppliedChanges): Promise<string> {
  return withSyncedDevice(async (device, db) => {
    applyChanges(db, toUndoChanges(lastApplied.changes), () => deleteAppliedChanges(lastApplied));
    return sendChanges(device, `Reverted ${countRecords(lastApplied.changes)}.`);
  });
}
