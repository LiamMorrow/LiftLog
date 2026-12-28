import { enqueueDeviceSyncMessage, writeDeviceSyncReceiver } from '@/db/device-sync';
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
import {
  flushDeviceSyncOutbox,
  putReceiver,
  selectCanReceiveDeviceSyncChanges,
  setPairingError,
} from '@/store/device-sync';
import { applyPatch } from '@/store/device-sync/apply-patch';
import { handleDriftCheck, handleRecordVersions } from '@/store/device-sync/drift-check';
import { DeviceSyncContext, handlePairingResult, handleRotateKey } from '@/store/device-sync/pairing-effects';
import { handleRemoveDevice } from '@/store/device-sync/remove-device-effects';
import { Instant } from '@js-joda/core';
import { asc, eq, inArray, notInArray, sql } from 'drizzle-orm';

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

export async function handleQueuedMessages(context: DeviceSyncContext) {
  const {
    dispatch,
    getState,
    extra: { db, logger },
  } = context;
  const { identity, pairingState } = getState().deviceSync;
  if (!selectCanReceiveDeviceSyncChanges(getState())) {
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
    if (!row || getState().deviceSync.identity?.deviceSyncId !== identity?.deviceSyncId) {
      return;
    }
    const message = readMessage(context, row.payload);
    if (message === 'update-required') {
      isUpdateRequired = true;
      continue;
    }
    if (message !== 'unreadable') {
      try {
        await handleMessage(context, message);
      } catch (error) {
        logger.error(`Could not handle a ${message.contents.type} message`, error);
        continue;
      }
    }
    db.delete(deviceSyncInboxQueueSchema).where(isRow).run();
  }
  if (isUpdateRequired) {
    dispatch(setPairingError('update-required'));
  }
}

function readMessage(
  { extra: { logger } }: DeviceSyncContext,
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

async function handleMessage(context: DeviceSyncContext, message: DeviceSyncMessage) {
  const {
    dispatch,
    getState,
    extra: { db, logger },
  } = context;
  const { contents, senderDeviceSyncId, sentAt } = message;
  if (contents.type === 'rotateKey') {
    handleRotateKey(context, message, contents);
    return;
  }
  if (contents.type === 'pairingResult') {
    handlePairingResult(context, senderDeviceSyncId, contents);
    return;
  }
  const { identity, receivers, removedDeviceSyncIds } = getState().deviceSync;
  const sender = receivers[senderDeviceSyncId];
  const isFromExpiredDevice = !sender && !removedDeviceSyncIds.includes(senderDeviceSyncId);
  if (identity && isFromExpiredDevice && contents.type === 'patch') {
    applyPatch(context, contents, identity.deviceSyncId);
    return;
  }
  if (!identity || !sender) {
    logger.warn('Ignoring a message from a device that does not sync with this device', senderDeviceSyncId);
    return;
  }
  if (contents.type === 'removeDevice') {
    await handleRemoveDevice(context, sender, contents);
    return;
  }
  if (contents.type === 'patch') {
    applyPatch(context, contents, identity.deviceSyncId);
  } else if (contents.type === 'addDevice') {
    addDevice(context, sender, contents);
  } else if (contents.type === 'driftCheck') {
    await handleDriftCheck(context, message, contents);
  } else {
    handleRecordVersions(context, message, contents);
  }
  if (sentAt.isAfter(sender.lastHeardFromAt)) {
    const updatedSender = { ...sender, lastHeardFromAt: sentAt };
    writeDeviceSyncReceiver(db, updatedSender);
    dispatch(putReceiver(updatedSender));
  }
}

function addDevice(
  { dispatch, getState, extra: { db } }: DeviceSyncContext,
  sender: DeviceSyncReceiver,
  contents: DeviceSyncAddDevice,
) {
  const { identity, receivers, removedDeviceSyncIds } = getState().deviceSync;
  const { deviceSyncId, deviceName, encryptionKey } = contents;
  if (
    deviceSyncId === identity?.deviceSyncId ||
    receivers[deviceSyncId] ||
    removedDeviceSyncIds.includes(deviceSyncId)
  ) {
    return;
  }
  const newReceiver = { deviceSyncId, name: deviceName, aesKey: encryptionKey, lastHeardFromAt: Instant.now() };
  db.transaction((tx) => {
    writeDeviceSyncReceiver(tx, newReceiver);
    Object.keys(receivers)
      .filter((id) => id !== sender.deviceSyncId)
      .forEach((id) => enqueueDeviceSyncMessage(tx, id, contents));
  });
  dispatch(putReceiver(newReceiver));
  dispatch(flushDeviceSyncOutbox());
}
