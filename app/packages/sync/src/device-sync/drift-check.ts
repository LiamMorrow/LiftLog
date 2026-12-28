import {
  enqueueDeviceSyncMessage,
  enqueueDriftCheck,
  readOldestQueuedMessageId,
  readReceiversToCheckForDrift,
} from '../db/device-sync';
import { countRecordsToSend, queueRecordsToRepair, readRecordVersions } from '../db/device-sync-records';
import {
  DeviceSyncDriftCheck,
  DeviceSyncMessage,
  DeviceSyncRecordType,
  DeviceSyncRecordVersions,
  RecordVersion,
} from '@liftlog/models/device-sync-models';
import type { DeviceSyncHost } from './host';
import { Duration, Instant } from '@js-joda/core';

const DriftCheckInterval = Duration.ofDays(1);

/** Only call this after fetching the inbox, because changes that are still on the server look like drift. */
export async function sendDriftChecks(host: DeviceSyncHost) {
  const { db } = host;
  const { identity, pairingState } = host.state.get();
  if (!identity || pairingState.type !== 'not-pairing') {
    return;
  }
  const now = Instant.now();
  const options = { isLiveSyncOn: host.device.isLiveSyncOn() };
  const receiverIds = readReceiversToCheckForDrift(db, now.minus(DriftCheckInterval)).filter(
    (id) => countRecordsToSend(db, id, options) === 0,
  );
  if (!receiverIds.length) {
    return;
  }
  const driftCheck = new DeviceSyncDriftCheck(await hashRecordVersions(host, readRecordVersions(db, options)));
  const { identity: currentIdentity, receivers } = host.state.get();
  if (currentIdentity?.deviceSyncId !== identity.deviceSyncId) {
    return;
  }
  db.transaction((tx) =>
    receiverIds.filter((id) => receivers[id]).forEach((id) => enqueueDriftCheck(tx, id, driftCheck, now)),
  );
  host.tasks.flushOutbox();
}

/** Replies with the versions of the records that differ. */
export async function handleDriftCheck(
  host: DeviceSyncHost,
  { messageId, senderDeviceSyncId }: DeviceSyncMessage,
  { hashes }: DeviceSyncDriftCheck,
) {
  const { db } = host;
  const isOlderMessageWaiting = readOldestQueuedMessageId(db) !== messageId;
  if (isOlderMessageWaiting) {
    return;
  }
  const versions = readRecordVersions(db, { isLiveSyncOn: host.device.isLiveSyncOn() });
  const ownHashes = await hashRecordVersions(host, versions);
  const differentTypes = (Object.keys(versions) as DeviceSyncRecordType[]).filter((x) => ownHashes[x] !== hashes[x]);
  if (!differentTypes.length || !host.state.get().receivers[senderDeviceSyncId]) {
    return;
  }
  const differentVersions = Object.fromEntries(differentTypes.map((x) => [x, versions[x]]));
  enqueueDeviceSyncMessage(db, senderDeviceSyncId, new DeviceSyncRecordVersions(differentVersions));
  host.tasks.flushOutbox();
}

/** Sends the records that the sender is missing. */
export function handleRecordVersions(
  host: DeviceSyncHost,
  { senderDeviceSyncId }: DeviceSyncMessage,
  { versions }: DeviceSyncRecordVersions,
) {
  host.db.transaction((tx) => queueRecordsToRepair(tx, senderDeviceSyncId, versions));
  host.tasks.flushOutbox();
}

async function hashRecordVersions(
  { encryptionService }: DeviceSyncHost,
  versions: Record<DeviceSyncRecordType, RecordVersion[]>,
) {
  const hashes = await Promise.all(
    Object.entries(versions).map(async ([type, records]) => {
      const values = records.map((x) => [x.id, x.changedAt.toEpochMilli(), x.changedBy]);
      return [type, await encryptionService.hashJsonAsync(values)];
    }),
  );
  return Object.fromEntries(hashes) as Record<DeviceSyncRecordType, string>;
}
