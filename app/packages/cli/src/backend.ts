import { BackendHeader, backendHeaderRecord, builtInBackendId } from '@liftlog/models/backend';
import { uuid } from '@liftlog/models/utils/uuid';
import type { RequestTarget } from '@liftlog/sync/api/api-client';
import {
  readAssignedBackend,
  readLiftLogBackendId,
  writeBackend,
  writeBackendAssignment,
} from '@liftlog/database/backends';
import type { Database } from '@liftlog/database/database';

const BuiltInBackendUrl = 'https://api.liftlog.online';

export interface DeviceSyncBackend extends RequestTarget {
  isBuiltIn: boolean;
}

export function readDeviceSyncBackend(db: Database): DeviceSyncBackend {
  const backend = readAssignedBackend(db, 'deviceSync');
  return backend?.type === 'custom'
    ? { url: backend.url, headers: backendHeaderRecord(backend), isBuiltIn: false }
    : { url: BuiltInBackendUrl, headers: {}, isBuiltIn: true };
}

/** Uses the built-in backend if there is no `url`. */
export function writeDeviceSyncBackend(db: Database, url: string | undefined, headers: BackendHeader[]) {
  db.transaction((tx) => {
    if (!url) {
      writeBackendAssignment(tx, 'deviceSync', builtInBackendId);
      return;
    }
    const id = readLiftLogBackendId(tx, url) ?? uuid();
    writeBackend(tx, { id, name: new URL(url).host, url, kind: 'liftlog', headers });
    writeBackendAssignment(tx, 'deviceSync', id);
  });
}
