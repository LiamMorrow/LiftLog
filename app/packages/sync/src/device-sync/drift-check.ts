import {
  enqueueDeviceSyncMessage,
  enqueueDriftCheck,
  readOldestQueuedMessageId,
  readReceiversToCheckForDrift,
} from '../db/device-sync';
import { countRecordsToSend, isSyncedWith, queueRecordsToRepair, readRecordVersions } from '../db/device-sync-records';
import {
  DeviceSyncDriftCheck,
  DeviceSyncMessage,
  DeviceSyncReceiver,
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
  const hashes = await hashRecordVersions(host, readRecordVersions(db, options));
  const { identity: currentIdentity, receivers } = host.state.get();
  if (currentIdentity?.deviceSyncId !== identity.deviceSyncId) {
    return;
  }
  db.transaction((tx) => {
    for (const receiver of receiverIds.flatMap((id) => receivers[id] ?? [])) {
      enqueueDriftCheck(tx, receiver.deviceSyncId, toDriftCheck(receiver, hashes), now);
    }
  });
  host.tasks.flushOutbox();
}

function toDriftCheck(receiver: DeviceSyncReceiver, hashes: Record<DeviceSyncRecordType, string>) {
  const recordTypes = Object.keys(hashes) as DeviceSyncRecordType[];
  const syncedTypes = recordTypes.filter((x) => isSyncedWith(receiver, x));
  return new DeviceSyncDriftCheck(Object.fromEntries(syncedTypes.map((x) => [x, hashes[x]])));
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
  const sender = host.state.get().receivers[senderDeviceSyncId];
  if (!sender) {
    return;
  }
  const differentTypes = (Object.keys(hashes) as DeviceSyncRecordType[]).filter(
    (x) => isSyncedWith(sender, x) && ownHashes[x] !== hashes[x],
  );
  if (!differentTypes.length) {
    return;
  }
  const differentVersions = Object.fromEntries(differentTypes.map((x) => [x, versions[x]]));
  enqueueDeviceSyncMessage(db, senderDeviceSyncId, new DeviceSyncRecordVersions(differentVersions));
  host.tasks.flushOutbox();
}

/** Sends the records that the sender is missing. */
export function handleRecordVersions(
  host: DeviceSyncHost,
  sender: DeviceSyncReceiver,
  { versions }: DeviceSyncRecordVersions,
) {
  host.db.transaction((tx) => queueRecordsToRepair(tx, sender, versions));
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
