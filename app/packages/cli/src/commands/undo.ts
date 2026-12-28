import { CliError } from '../cli-error';
import { countRecords } from '../describe-changes';
import { applyChanges, deleteAppliedChanges, readLastAppliedChanges, toUndoChanges } from '../record-changes';
import { sendAndReport, withSyncedDevice } from '../synced-device';

export async function undo() {
  const lastApplied = readLastAppliedChanges();
  if (!lastApplied) {
    throw new CliError('There is nothing to undo.');
  }
  await withSyncedDevice(async (device, db) => {
    applyChanges(db, toUndoChanges(lastApplied.changes), () => deleteAppliedChanges(lastApplied));
    await sendAndReport(device, `Reverted ${countRecords(lastApplied.changes)}.`);
  });
}
