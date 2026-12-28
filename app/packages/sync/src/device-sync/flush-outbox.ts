import { fromDeviceSyncMessageContentsJSON } from '@liftlog/models/device-sync-models';
import { fromAesKeyJSON } from '@liftlog/models/storage/versions/latest';
import { deviceSyncMessageContentsMigrations } from '@liftlog/models/storage/versions/migrations';
import { asc, eq } from 'drizzle-orm';
import { deviceSyncOutboxSchema } from '@liftlog/database/schema';
import type { DeviceSyncHost } from './host';
import { leaveWithExpiredRegistration } from './remove-device';
import { sendChanges } from './send-changes';
import { queueInitialSync, sendInitialSync } from './send-initial-sync';
import { sendMessage } from './send-message';
import { stopSyncing } from './stop-syncing';

/** Returns false if there are messages to retry. */
export async function flushOutbox(host: DeviceSyncHost): Promise<boolean> {
  const { db } = host;
  const { identity, isRegistrationExpired } = host.state.get();
  if (!identity) {
    return true;
  }
  queueInitialSync(host);
  const rows = db.select().from(deviceSyncOutboxSchema).orderBy(asc(deviceSyncOutboxSchema.seq)).all();
  const blockedReceivers = new Set<string>();
  const goneReceivers = new Set<string>();

  for (const { seq, receiverDeviceSyncId, contents, encryptionKey } of rows) {
    if (blockedReceivers.has(receiverDeviceSyncId)) {
      continue;
    }
    const removeRow = () => db.delete(deviceSyncOutboxSchema).where(eq(deviceSyncOutboxSchema.seq, seq)).run();
    const key = encryptionKey
      ? fromAesKeyJSON(encryptionKey)
      : host.state.get().receivers[receiverDeviceSyncId]?.aesKey;
    if (!key || goneReceivers.has(receiverDeviceSyncId)) {
      removeRow();
      continue;
    }

    const messageContents = fromDeviceSyncMessageContentsJSON(deviceSyncMessageContentsMigrations.migrate(contents));
    const result = await sendMessage(host, receiverDeviceSyncId, messageContents, key, {
      replacesMessagesAbout: messageContents.type === 'driftCheck' ? 'driftCheck' : undefined,
    });
    if (result === 'stopped-syncing') {
      return true;
    }
    if (result === 'try-again' || (result === 'refused' && !isRegistrationExpired)) {
      blockedReceivers.add(receiverDeviceSyncId);
      continue;
    }
    removeRow();
    if (result === 'receiver-gone') {
      goneReceivers.add(receiverDeviceSyncId);
    }
  }

  if (isRegistrationExpired) {
    return blockedReceivers.size === 0 && (await leaveWithExpiredRegistration(host));
  }

  for (const receiverDeviceSyncId of Object.keys(host.state.get().receivers)) {
    if (blockedReceivers.has(receiverDeviceSyncId)) {
      continue;
    }
    const { pairingState } = host.state.get();
    const needsInitialSync =
      pairingState.type === 'sending-initial-sync' &&
      pairingState.receiverDeviceSyncId === receiverDeviceSyncId &&
      !pairingState.isSent;
    const isEverythingSent = needsInitialSync
      ? await sendInitialSync(host)
      : await sendChanges(host, receiverDeviceSyncId);
    if (!isEverythingSent) {
      blockedReceivers.add(receiverDeviceSyncId);
    }
  }

  const { pairingState, receivers } = host.state.get();
  const isLastDevice = Object.keys(receivers).length === 0 && pairingState.type === 'not-pairing';
  if (isLastDevice && blockedReceivers.size === 0) {
    await stopSyncing(host);
  }
  return blockedReceivers.size === 0;
}
