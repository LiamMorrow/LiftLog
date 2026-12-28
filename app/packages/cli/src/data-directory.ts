import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function getDataDirectory(): string {
  return process.env.LIFTLOG_HOME || getDefaultDataDirectory();
}

export function getDatabasePath(): string {
  return join(getDataDirectory(), 'liftlog.db');
}

function getDefaultDataDirectory(): string {
  return join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'liftlog');
}

/** Only this user can open the directory, because the database has the keys of this device and the feed account. */
export function createDataDirectory(directory: string) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
}
