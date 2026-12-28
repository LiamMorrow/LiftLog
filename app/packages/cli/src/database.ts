import type { Database } from '@liftlog/database/database';
import { MigrationBundle, runMigrations } from '@liftlog/database/run-migrations';
import migrations from '@liftlog/database/drizzle/migrations';
import { jsMigrations } from '@liftlog/database/js-migrations';
import { sql } from 'drizzle-orm';
import { BetterSQLiteSession } from 'drizzle-orm/better-sqlite3/session';
import { BaseSQLiteDatabase, SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import { chmodSync, existsSync } from 'node:fs';
import { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { dirname } from 'node:path';
import { CliError } from './cli-error';
import { createDataDirectory, getDatabasePath } from './data-directory';

export interface OpenDatabase {
  db: Database;
  close(): void;
}

/** Opens the database, creates it if it doesn't exist, and migrates it to the latest schema. */
export async function openDatabase(path: string): Promise<OpenDatabase> {
  createDataDirectory(dirname(path));
  const connection = new DatabaseSync(path, { enableForeignKeyConstraints: false, timeout: 5_000 });
  chmodSync(path, 0o600);
  const { db, dialect, session } = createDrizzle(connection);
  const driver = {
    migrate: async (bundle: MigrationBundle) => dialect.migrate(toMigrationMeta(bundle), session),
    createInstance: () => createDrizzle(connection).db,
  };
  await runMigrations(db, driver, migrations, jsMigrations);
  db.run(sql`PRAGMA foreign_keys = ON`);
  return { db, close: () => connection.close() };
}

/** Opens the database of a computer that has been paired before. */
export async function withDatabase<T>(run: (db: Database) => T | Promise<T>): Promise<T> {
  const path = getDatabasePath();
  if (!existsSync(path)) {
    throw new CliError('This computer is not paired. Run the pair command first.');
  }
  const { db, close } = await openDatabase(path);
  try {
    return await run(db);
  } finally {
    close();
  }
}

function createDrizzle(connection: DatabaseSync) {
  const dialect = new SQLiteSyncDialect();
  const session = new BetterSQLiteSession(toBetterSQLiteClient(connection), dialect, undefined);
  const db = new BaseSQLiteDatabase('sync', dialect, session, undefined) as unknown as Database;
  return { db, dialect, session };
}

/** Drizzle has no driver for `node:sqlite`, but its better-sqlite3 session only uses these functions. */
function toBetterSQLiteClient(connection: DatabaseSync) {
  const client = {
    prepare(source: string) {
      const statement = connection.prepare(source);
      const prepared = {
        run: (...params: unknown[]) => statement.run(...params.map(toInputValue)),
        all: (...params: unknown[]) => statement.all(...params.map(toInputValue)),
        get: (...params: unknown[]) => statement.get(...params.map(toInputValue)),
        raw() {
          statement.setReturnArrays(true);
          return prepared;
        },
      };
      return prepared;
    },
    transaction: <T, R>(write: (tx: T) => R) => ({
      deferred(tx: T): R {
        connection.exec('BEGIN');
        try {
          const result = write(tx);
          connection.exec('COMMIT');
          return result;
        } catch (error) {
          connection.exec('ROLLBACK');
          throw error;
        }
      },
    }),
  };
  return client;
}

function toInputValue(value: unknown) {
  return (typeof value === 'boolean' ? Number(value) : value) as SQLInputValue;
}

function toMigrationMeta({ journal, migrations: sqlByKey }: MigrationBundle) {
  return journal.entries.map(({ idx, when, tag, breakpoints }) => {
    const source = sqlByKey[`m${idx.toString().padStart(4, '0')}`];
    if (source === undefined) {
      throw new Error(`Missing migration: ${tag}`);
    }
    return { sql: source.split('--> statement-breakpoint'), bps: breakpoints, folderMillis: when, hash: '' };
  });
}
