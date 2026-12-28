import type { Database } from '@liftlog/database/database';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { CliError } from '../cli-error';
import { confirm } from '../confirm';
import { readRecordChanges } from '../exported-record';
import type { RecordChange } from '../record-changes';
import type { RecordSelection } from '../select-records';
import { withSyncedDevice } from '../synced-device';
import { confirmAndSave, showChanges } from './apply';

export async function edit(selectRecords: RecordSelection) {
  if (!process.stdin.isTTY) {
    throw new CliError('Editing requires an interactive terminal. Use get and apply in a script.');
  }
  await withSyncedDevice(async (device, db) => {
    const records = selectRecords(db);
    if (!records.length) {
      throw new CliError('Nothing matches these filters.');
    }
    const path = join(mkdtempSync(join(tmpdir(), 'liftlog-')), 'edit.json');
    writeFileSync(path, `${JSON.stringify(records, undefined, 2)}\n`, { mode: 0o600 });
    let isFinished = false;
    try {
      const changes = await editUntilValid(db, path);
      if (changes) {
        showChanges(changes);
        isFinished = !changes.length || (await confirmAndSave(device, db, changes, { yes: false }));
      }
    } finally {
      if (isFinished) {
        rmSync(dirname(path), { recursive: true });
      } else {
        console.log(`Your edits are in ${path}`);
      }
    }
  });
}

/** Returns undefined if the user gives up on a file with problems. */
async function editUntilValid(db: Database, path: string): Promise<RecordChange[] | undefined> {
  while (true) {
    openEditor(path);
    try {
      return readRecordChanges(db, readFileSync(path, 'utf8'));
    } catch (error) {
      if (!(error instanceof CliError)) {
        throw error;
      }
      console.error(error.message);
      if (!(await confirm('\nOpen the editor again?'))) {
        return undefined;
      }
    }
  }
}

function openEditor(path: string) {
  const editor = process.env.VISUAL || process.env.EDITOR || (process.platform === 'win32' ? 'notepad' : 'vi');
  const { status } = spawnSync(`${editor} "${path}"`, { shell: true, stdio: 'inherit' });
  if (status !== 0) {
    throw new CliError(`The editor "${editor}" failed. Set EDITOR to use another editor.`);
  }
}
