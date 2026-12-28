import { Column, eq, sql } from 'drizzle-orm';
import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { AnySQLiteTable, IndexColumn, SQLiteColumn } from 'drizzle-orm/sqlite-core';

type JsonTableValue<T, K> = {
  id: K;
  payload: T;
};

export function readPayload<T>(
  db: ExpoSQLiteDatabase,
  schema: AnySQLiteTable & { id: SQLiteColumn; payload: SQLiteColumn & { _: { $type: T } } },
  id: string,
): T | undefined {
  const row = db.select({ payload: schema.payload }).from(schema).where(eq(schema.id, id)).get();
  return row?.payload as T | undefined;
}

export function upsert<T, K>(
  db: ExpoSQLiteDatabase,
  schema: AnySQLiteTable & {
    id: IndexColumn;
    payload: Column & { _: { $type: T } };
  },
  values: JsonTableValue<T, K>[],
) {
  if (!values.length) {
    return;
  }
  db.insert(schema)
    .values(values)
    .onConflictDoUpdate({
      target: schema.id,
      set: {
        payload: sql.raw(`excluded.${schema.payload.name}`),
      },
    })
    .run();
}
