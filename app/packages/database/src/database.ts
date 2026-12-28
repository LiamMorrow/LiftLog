import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

/** Any drizzle database with a synchronous SQLite driver. */
export type Database = BaseSQLiteDatabase<'sync', unknown>;
