import { enqueueDeviceSyncMessage, writeDeviceSyncReceiver } from '../db/device-sync';
import { deviceSyncInboxQueueSchema } from '@liftlog/database/schema';
import {
  DeviceSyncAddDevice,
  DeviceSyncMessage,
  DeviceSyncMessageContents,
  DeviceSyncReceiver,
} from '@liftlog/models/device-sync-models';
import { AnyVersionDeviceSyncMessageJSON } from '@liftlog/models/storage/versions/any';
import { deviceSyncMessageMigrations } from '@liftlog/models/storage/versions/migrations';
import { UnsupportedVersionError } from '@liftlog/models/storage/versions/migrations/migrator';
import { Instant } from '@js-joda/core';
import { asc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { applyPatch } from './apply-patch';
import { handleDriftCheck, handleRecordVersions } from './drift-check';
import type { DeviceSyncHost } from './host';
import { handlePairingResult, handleRotateKey } from './pairing';
import { withReceiver } from './receivers';
import { handleRemoveDevice } from './remove-device';

const HandledTypes: DeviceSyncMessageContents['type'][] = [
  'patch',
  'addDevice',
  'rotateKey',
  'pairingResult',
  'removeDevice',
  'driftCheck',
  'recordVersions',
];
/** The other messages wait until this device has saved the initial sync. */
const TypesHandledBeforeInitialSync: DeviceSyncMessageContents['type'][] = ['removeDevice'];
const messageType = sql`json_extract(${deviceSyncInboxQueueSchema.payload}, '$.contents.type')`;

export async function handleQueuedMessages(host: DeviceSyncHost) {
  const { db, logger } = host;
  const { identity, pairingState } = host.state.get();
  if (!host.device.canReceiveChanges()) {
    return;
  }
  const handledTypes = pairingState.type === 'receiving-initial-sync' ? TypesHandledBeforeInitialSync : HandledTypes;
  const rows = db
    .select({ seq: deviceSyncInboxQueueSchema.seq })
    .from(deviceSyncInboxQueueSchema)
    .where(inArray(messageType, handledTypes))
    .orderBy(asc(deviceSyncInboxQueueSchema.seq))
    .all();
  const unknownMessage = db
    .select({ seq: deviceSyncInboxQueueSchema.seq })
    .from(deviceSyncInboxQueueSchema)
    .where(notInArray(messageType, HandledTypes))
    .get();
  let isUpdateRequired = unknownMessage !== undefined;
  for (const { seq } of rows) {
    const isRow = eq(deviceSyncInboxQueueSchema.seq, seq);
    const row = db.select().from(deviceSyncInboxQueueSchema).where(isRow).get();
    if (!row || host.state.get().identity?.deviceSyncId !== identity?.deviceSyncId) {
      return;
    }
    const message = readMessage(host, row.payload);
    if (message === 'update-required') {
      isUpdateRequired = true;
      continue;
    }
    if (message !== 'unreadable') {
      try {
        await handleMessage(host, message);
      } catch (error) {
        logger.error(`Could not handle a ${message.contents.type} message`, error);
        continue;
      }
    }
    db.delete(deviceSyncInboxQueueSchema).where(isRow).run();
  }
  if (isUpdateRequired) {
    host.state.update({ pairingError: 'update-required' });
  }
}

function readMessage(
  { logger }: DeviceSyncHost,
  payload: AnyVersionDeviceSyncMessageJSON,
): DeviceSyncMessage | 'update-required' | 'unreadable' {
  try {
    return DeviceSyncMessage.fromJSON(deviceSyncMessageMigrations.migrate(payload));
  } catch (error) {
    logger.warn('Could not read a device sync message', error);
    if (error instanceof UnsupportedVersionError) {
      return 'update-required';
    }
    return 'unreadable';
  }
}

async function handleMessage(host: DeviceSyncHost, message: DeviceSyncMessage) {
  const { db, logger } = host;
  const { contents, senderDeviceSyncId, sentAt } = message;
  if (contents.type === 'rotateKey') {
    handleRotateKey(host, message, contents);
    return;
  }
  if (contents.type === 'pairingResult') {
    handlePairingResult(host, senderDeviceSyncId, contents);
    return;
  }
  const { identity, receivers, removedDeviceSyncIds } = host.state.get();
  const sender = receivers[senderDeviceSyncId];
  const isFromExpiredDevice = !sender && !removedDeviceSyncIds.includes(senderDeviceSyncId);
  if (identity && isFromExpiredDevice && contents.type === 'patch') {
    host.events.onPatchApplied(applyPatch(db, contents, identity.deviceSyncId));
    return;
  }
  if (!identity || !sender) {
    logger.warn('Ignoring a message from a device that does not sync with this device', senderDeviceSyncId);
    return;
  }
  if (contents.type === 'removeDevice') {
    await handleRemoveDevice(host, sender, contents);
    return;
  }
  if (contents.type === 'patch') {
    host.events.onPatchApplied(applyPatch(db, contents, identity.deviceSyncId));
  } else if (contents.type === 'addDevice') {
    addDevice(host, sender, contents);
  } else if (contents.type === 'driftCheck') {
    await handleDriftCheck(host, message, contents);
  } else {
    handleRecordVersions(host, sender, contents);
  }
  if (sentAt.isAfter(sender.lastHeardFromAt)) {
    const updatedSender = { ...sender, lastHeardFromAt: sentAt };
    writeDeviceSyncReceiver(db, updatedSender);
    host.state.update({ receivers: withReceiver(host.state.get().receivers, updatedSender) });
  }
}

function addDevice(host: DeviceSyncHost, sender: DeviceSyncReceiver, contents: DeviceSyncAddDevice) {
  const { identity, receivers, removedDeviceSyncIds } = host.state.get();
  const { deviceSyncId, deviceName, encryptionKey, syncsFeed } = contents;
  if (
    deviceSyncId === identity?.deviceSyncId ||
    receivers[deviceSyncId] ||
    removedDeviceSyncIds.includes(deviceSyncId)
  ) {
    return;
  }
  const newReceiver: DeviceSyncReceiver = {
    deviceSyncId,
    name: deviceName,
    aesKey: encryptionKey,
    lastHeardFromAt: Instant.now(),
    syncsFeed,
  };
  host.db.transaction((tx) => {
    writeDeviceSyncReceiver(tx, newReceiver);
    Object.keys(receivers)
      .filter((id) => id !== sender.deviceSyncId)
      .forEach((id) => enqueueDeviceSyncMessage(tx, id, contents));
  });
  host.state.update({ receivers: withReceiver(receivers, newReceiver) });
  host.tasks.flushOutbox();
}
