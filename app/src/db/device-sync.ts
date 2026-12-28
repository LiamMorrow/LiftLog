import {
  deviceSyncInboxPartsSchema,
  deviceSyncInboxQueueSchema,
  deviceSyncOutboxSchema,
  deviceSyncReceiversSchema,
  deviceSyncRecordsSchema,
  deviceSyncRemovedDevicesSchema,
  deviceSyncSchema,
  deviceSyncUnsentRecordsSchema,
} from '@/db/schema';
import {
  DeviceSyncDriftCheck,
  DeviceSyncIdentity,
  DeviceSyncMessageContents,
  DeviceSyncMessagePart,
  DeviceSyncReceiver,
  FeedAccountToDelete,
  InitialSyncPairingState,
} from '@/models/device-sync-models';
import { AesKey } from '@/models/encryption-models';
import { AnyVersionDeviceSyncMessageJSON } from '@/models/storage/versions/any';
import {
  fromAesKeyJSON,
  fromBase64Uint8ArrayJSON,
  toAesKeyJSON,
  toBase64Uint8ArrayJSON,
} from '@/models/storage/versions/latest';
import { fromJsonBytes } from '@/services/encryption-service';
import { Duration, Instant } from '@js-joda/core';
import { and, asc, count, eq, isNull, lt, or } from 'drizzle-orm';
import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

const UnfinishedMessageLifetime = Duration.ofDays(7);

export function readDeviceSync(db: ExpoSQLiteDatabase) {
  const row = db.select().from(deviceSyncSchema).get();
  if (!row) {
    return undefined;
  }
  const receivers = db
    .select()
    .from(deviceSyncReceiversSchema)
    .all()
    .map(({ deviceSyncId, name, aesKey, lastHeardFromAtMs }): DeviceSyncReceiver => ({
      deviceSyncId,
      name,
      aesKey: fromAesKeyJSON(aesKey),
      lastHeardFromAt: Instant.ofEpochMilli(lastHeardFromAtMs),
    }));
  return {
    identity: {
      deviceSyncId: row.deviceSyncId,
      name: row.name,
      secret: row.secret,
      decryptionKey: fromAesKeyJSON(row.decryptionKey),
    },
    pairingState: row.pairingState ?? { type: 'not-pairing' as const },
    receivers: Object.fromEntries(receivers.map((x) => [x.deviceSyncId, x])),
    removedDeviceSyncIds: db
      .select()
      .from(deviceSyncRemovedDevicesSchema)
      .all()
      .map((x) => x.deviceSyncId),
    leftSessionId: row.leftSessionId ?? undefined,
  };
}

export function writeDeviceSyncIdentity(
  db: ExpoSQLiteDatabase,
  identity: DeviceSyncIdentity,
  pairingState: InitialSyncPairingState | undefined,
) {
  const values = {
    deviceSyncId: identity.deviceSyncId,
    name: identity.name,
    secret: identity.secret,
    decryptionKey: toAesKeyJSON(identity.decryptionKey),
    pairingState: pairingState ?? null,
  };
  db.insert(deviceSyncSchema)
    .values({ id: 0, ...values })
    .onConflictDoUpdate({ target: deviceSyncSchema.id, set: values })
    .run();
}

export function writePairingState(db: ExpoSQLiteDatabase, pairingState: InitialSyncPairingState | undefined) {
  db.update(deviceSyncSchema)
    .set({ pairingState: pairingState ?? null })
    .run();
}

export function readFeedAccountToDelete(db: ExpoSQLiteDatabase): FeedAccountToDelete | undefined {
  const row = db.select({ account: deviceSyncSchema.feedAccountToDelete }).from(deviceSyncSchema).get();
  return row?.account ?? undefined;
}

export function writeFeedAccountToDelete(db: ExpoSQLiteDatabase, account: FeedAccountToDelete | undefined) {
  db.update(deviceSyncSchema)
    .set({ feedAccountToDelete: account ?? null })
    .run();
}

export function writeDeviceSyncReceiver(db: ExpoSQLiteDatabase, receiver: DeviceSyncReceiver) {
  const values = {
    name: receiver.name,
    aesKey: toAesKeyJSON(receiver.aesKey),
    lastHeardFromAtMs: receiver.lastHeardFromAt.toEpochMilli(),
  };
  db.insert(deviceSyncReceiversSchema)
    .values({ deviceSyncId: receiver.deviceSyncId, ...values })
    .onConflictDoUpdate({ target: deviceSyncReceiversSchema.deviceSyncId, set: values })
    .run();
}

export function deleteDeviceSyncReceiver(tx: ExpoSQLiteDatabase, deviceSyncId: string) {
  tx.delete(deviceSyncOutboxSchema).where(eq(deviceSyncOutboxSchema.receiverDeviceSyncId, deviceSyncId)).run();
  tx.delete(deviceSyncUnsentRecordsSchema)
    .where(eq(deviceSyncUnsentRecordsSchema.receiverDeviceSyncId, deviceSyncId))
    .run();
  tx.delete(deviceSyncReceiversSchema).where(eq(deviceSyncReceiversSchema.deviceSyncId, deviceSyncId)).run();
}

export function enqueueDeviceSyncMessage(
  db: ExpoSQLiteDatabase,
  receiverDeviceSyncId: string,
  contents: DeviceSyncMessageContents,
  encryptionKey?: AesKey,
) {
  db.insert(deviceSyncOutboxSchema)
    .values({
      receiverDeviceSyncId,
      contents: contents.toJSON(),
      encryptionKey: encryptionKey && toAesKeyJSON(encryptionKey),
    })
    .run();
}

export function readReceiversToCheckForDrift(db: ExpoSQLiteDatabase, lastCheckedBefore: Instant): string[] {
  const { deviceSyncId, lastDriftCheckAtMs } = deviceSyncReceiversSchema;
  return db
    .select({ id: deviceSyncId })
    .from(deviceSyncReceiversSchema)
    .where(or(isNull(lastDriftCheckAtMs), lt(lastDriftCheckAtMs, lastCheckedBefore.toEpochMilli())))
    .all()
    .map((x) => x.id);
}

export function enqueueDriftCheck(
  tx: ExpoSQLiteDatabase,
  receiverDeviceSyncId: string,
  driftCheck: DeviceSyncDriftCheck,
  now: Instant,
) {
  enqueueDeviceSyncMessage(tx, receiverDeviceSyncId, driftCheck);
  tx.update(deviceSyncReceiversSchema)
    .set({ lastDriftCheckAtMs: now.toEpochMilli() })
    .where(eq(deviceSyncReceiversSchema.deviceSyncId, receiverDeviceSyncId))
    .run();
}

export function readOldestQueuedMessageId(db: ExpoSQLiteDatabase): string | undefined {
  return db
    .select({ messageId: deviceSyncInboxQueueSchema.messageId })
    .from(deviceSyncInboxQueueSchema)
    .orderBy(asc(deviceSyncInboxQueueSchema.seq))
    .limit(1)
    .get()?.messageId;
}

/** The receiver only switches to its new key once it has received the messages that are already queued. */
export function keepKeyOfQueuedMessages(tx: ExpoSQLiteDatabase, { deviceSyncId, aesKey }: DeviceSyncReceiver) {
  tx.update(deviceSyncOutboxSchema)
    .set({ encryptionKey: toAesKeyJSON(aesKey) })
    .where(
      and(eq(deviceSyncOutboxSchema.receiverDeviceSyncId, deviceSyncId), isNull(deviceSyncOutboxSchema.encryptionKey)),
    )
    .run();
}

export function writeRemovedDevice(
  tx: ExpoSQLiteDatabase,
  removedDeviceSyncId: string,
  { identity, receivers }: { identity: DeviceSyncIdentity; receivers: Record<string, DeviceSyncReceiver> },
) {
  deleteDeviceSyncReceiver(tx, removedDeviceSyncId);
  tx.insert(deviceSyncRemovedDevicesSchema).values({ deviceSyncId: removedDeviceSyncId }).onConflictDoNothing().run();
  tx.update(deviceSyncSchema)
    .set({ decryptionKey: toAesKeyJSON(identity.decryptionKey) })
    .run();
  Object.values(receivers).forEach((x) => writeDeviceSyncReceiver(tx, x));
}

/** Saves the part. The last part to arrive moves the whole message to the inbox queue. */
export function saveDeviceSyncMessagePart(
  db: ExpoSQLiteDatabase,
  { messageId, partIndex, partCount, data }: DeviceSyncMessagePart,
) {
  const now = Instant.now();
  const isPartOfMessage = eq(deviceSyncInboxPartsSchema.messageId, messageId);
  db.transaction((tx) => {
    tx.delete(deviceSyncInboxPartsSchema)
      .where(lt(deviceSyncInboxPartsSchema.receivedAtMs, now.minus(UnfinishedMessageLifetime).toEpochMilli()))
      .run();
    tx.insert(deviceSyncInboxPartsSchema)
      .values({ messageId, partIndex, data: toBase64Uint8ArrayJSON(data), receivedAtMs: now.toEpochMilli() })
      .onConflictDoNothing()
      .run();
    const saved = tx.select({ count: count() }).from(deviceSyncInboxPartsSchema).where(isPartOfMessage).get();
    if (saved?.count !== partCount) {
      return;
    }
    const parts = tx
      .select({ data: deviceSyncInboxPartsSchema.data })
      .from(deviceSyncInboxPartsSchema)
      .where(isPartOfMessage)
      .orderBy(asc(deviceSyncInboxPartsSchema.partIndex))
      .all();
    tx.delete(deviceSyncInboxPartsSchema).where(isPartOfMessage).run();
    const messageBytes = joinBytes(parts.map((x) => fromBase64Uint8ArrayJSON(x.data)));
    tx.insert(deviceSyncInboxQueueSchema)
      .values({ messageId, payload: fromJsonBytes<AnyVersionDeviceSyncMessageJSON>(messageBytes) })
      .onConflictDoNothing()
      .run();
  });
}

function joinBytes(chunks: Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(chunks.reduce((length, chunk) => length + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined;
}

export function clearDeviceSync(tx: ExpoSQLiteDatabase) {
  tx.delete(deviceSyncOutboxSchema).run();
  tx.delete(deviceSyncInboxQueueSchema).run();
  tx.delete(deviceSyncInboxPartsSchema).run();
  tx.delete(deviceSyncUnsentRecordsSchema).run();
  tx.delete(deviceSyncRecordsSchema).run();
  tx.delete(deviceSyncReceiversSchema).run();
  tx.delete(deviceSyncRemovedDevicesSchema).run();
  tx.delete(deviceSyncSchema).run();
}
