import type { Database } from '@liftlog/database/database';
import { readFileSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { CliError } from '../cli-error';
import { confirm } from '../confirm';
import { withDatabase } from '../database';
import { countRecords, describeChanges } from '../describe-changes';
import { readRecordChanges } from '../exported-record';
import { applyChanges, RecordChange, writeAppliedChanges } from '../record-changes';
import type { SyncDevice } from '../sync-device';
import { sendAndReport, syncDevice, withSyncedDevice } from '../synced-device';

export interface ApplyOptions {
  dryRun?: boolean;
  yes?: boolean;
}

export async function apply(file: string, { dryRun, yes }: ApplyOptions) {
  if (!dryRun && !yes && (file === '-' || !process.stdin.isTTY)) {
    throw new CliError(
      'There is no terminal to confirm the changes in. Add --yes to apply them, or --dry-run to see them.',
    );
  }
  const input = await readInput(file);
  if (dryRun) {
    await withDatabase((db) => {
      showChanges(readRecordChanges(db, input));
    });
    return;
  }
  await withSyncedDevice(async (device, db) => {
    const changes = readRecordChanges(db, input);
    showChanges(changes);
    if (changes.length) {
      await confirmAndSave(device, db, changes, { yes: !!yes });
    }
  });
}

export function showChanges(changes: RecordChange[]) {
  console.log(changes.length ? describeChanges(changes) : 'There is nothing to change.');
}

/** Returns false if the user doesn't confirm the changes. */
export async function confirmAndSave(
  device: SyncDevice,
  db: Database,
  changes: RecordChange[],
  { yes }: { yes: boolean },
): Promise<boolean> {
  if (!yes) {
    if (!(await confirm(`\nApply changes to ${countRecords(changes)} on all of your devices?`))) {
      console.log('Nothing was changed.');
      return false;
    }
    await syncDevice(device);
  }
  applyChanges(db, changes, writeAppliedChanges);
  await sendAndReport(device, `Changed ${countRecords(changes)}. Run "liftlog undo" to revert.`);
  return true;
}

async function readInput(file: string): Promise<string> {
  try {
    return file === '-' ? await text(process.stdin) : readFileSync(file, 'utf8');
  } catch (error) {
    throw new CliError(`Could not read ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
