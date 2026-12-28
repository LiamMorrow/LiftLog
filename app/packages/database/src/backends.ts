import { backendAssignmentsSchema, backendHeadersSchema, backendsSchema } from './schema';
import { Backend, BackendFeature, BackendId, builtInBackendId } from '@liftlog/models/backend';
import { DeviceSyncFeedBackend } from '@liftlog/models/device-sync-models';
import { and, eq } from 'drizzle-orm';
import { Database } from './database';

/** Undefined when no backend is assigned to the feed. */
export function readFeedBackend(db: Database): DeviceSyncFeedBackend | undefined {
  return readAssignedBackend(db, 'feed');
}

export function readAssignedBackend(db: Database, feature: BackendFeature): DeviceSyncFeedBackend | undefined {
  const assignment = db
    .select({ backendId: backendAssignmentsSchema.backendId })
    .from(backendAssignmentsSchema)
    .where(eq(backendAssignmentsSchema.feature, feature))
    .get();
  if (!assignment || assignment.backendId === builtInBackendId) {
    return assignment && { type: 'built-in' };
  }
  const backend = db
    .select({ name: backendsSchema.name, url: backendsSchema.url })
    .from(backendsSchema)
    .where(eq(backendsSchema.id, assignment.backendId))
    .get();
  const headers = db
    .select({ name: backendHeadersSchema.name, value: backendHeadersSchema.value })
    .from(backendHeadersSchema)
    .where(eq(backendHeadersSchema.backendId, assignment.backendId))
    .all();
  return backend && { type: 'custom', ...backend, headers };
}

export function readLiftLogBackendId(db: Database, url: string): BackendId | undefined {
  return db
    .select({ id: backendsSchema.id })
    .from(backendsSchema)
    .where(and(eq(backendsSchema.url, url), eq(backendsSchema.kind, 'liftlog')))
    .get()?.id;
}

export function writeBackend(tx: Database, { id, name, url, kind, headers }: Backend) {
  tx.insert(backendsSchema)
    .values({ id, name, url, kind })
    .onConflictDoUpdate({ target: backendsSchema.id, set: { name, url, kind } })
    .run();
  tx.delete(backendHeadersSchema).where(eq(backendHeadersSchema.backendId, id)).run();
  const rows = headers.filter((header) => header.name.trim());
  if (rows.length) {
    tx.insert(backendHeadersSchema)
      .values(rows.map((header) => ({ backendId: id, name: header.name.trim(), value: header.value })))
      .run();
  }
}

export function writeBackendAssignment(db: Database, feature: BackendFeature, backendId: BackendId) {
  db.insert(backendAssignmentsSchema)
    .values({ feature, backendId })
    .onConflictDoUpdate({ target: backendAssignmentsSchema.feature, set: { backendId } })
    .run();
}
