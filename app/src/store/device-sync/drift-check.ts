import {
  enqueueDeviceSyncMessage,
  enqueueDriftCheck,
  readOldestQueuedMessageId,
  readReceiversToCheckForDrift,
} from '@/db/device-sync';
import { countRecordsToSend, queueRecordsToRepair, readRecordVersions } from '@/db/device-sync-records';
import {
  DeviceSyncDriftCheck,
  DeviceSyncMessage,
  DeviceSyncRecordType,
  DeviceSyncRecordVersions,
  RecordVersion,
} from '@liftlog/models/device-sync-models';
import { toJsonBytes } from '@liftlog/models/utils/json-bytes';
import { flushDeviceSyncOutbox } from '@/store/device-sync';
import type { DeviceSyncContext } from '@/store/device-sync/pairing-effects';
import { toUrlSafeHexString } from '@/utils/to-url-safe-hex-string';
import { Duration, Instant } from '@js-joda/core';

const DriftCheckInterval = Duration.ofDays(1);

/** Only call this after fetching the inbox, because changes that are still on the server look like drift. */
export async function sendDriftChecks(context: DeviceSyncContext) {
  const {
    dispatch,
    getState,
    extra: { db },
  } = context;
  const { identity, pairingState } = getState().deviceSync;
  if (!identity || pairingState.type !== 'not-pairing') {
    return;
  }
  const now = Instant.now();
  const options = { isLiveSyncOn: getState().settings.liveSyncEnabled };
  const receiverIds = readReceiversToCheckForDrift(db, now.minus(DriftCheckInterval)).filter(
    (id) => countRecordsToSend(db, id, options) === 0,
  );
  if (!receiverIds.length) {
    return;
  }
  const driftCheck = new DeviceSyncDriftCheck(await hashRecordVersions(context, readRecordVersions(db, options)));
  const { deviceSync } = getState();
  if (deviceSync.identity?.deviceSyncId !== identity.deviceSyncId) {
    return;
  }
  db.transaction((tx) =>
    receiverIds.filter((id) => deviceSync.receivers[id]).forEach((id) => enqueueDriftCheck(tx, id, driftCheck, now)),
  );
  dispatch(flushDeviceSyncOutbox());
}

/** Replies with the versions of the records that differ. */
export async function handleDriftCheck(
  context: DeviceSyncContext,
  { messageId, senderDeviceSyncId }: DeviceSyncMessage,
  { hashes }: DeviceSyncDriftCheck,
) {
  const {
    dispatch,
    getState,
    extra: { db },
  } = context;
  const isOlderMessageWaiting = readOldestQueuedMessageId(db) !== messageId;
  if (isOlderMessageWaiting) {
    return;
  }
  const versions = readRecordVersions(db, { isLiveSyncOn: getState().settings.liveSyncEnabled });
  const ownHashes = await hashRecordVersions(context, versions);
  const differentTypes = (Object.keys(versions) as DeviceSyncRecordType[]).filter((x) => ownHashes[x] !== hashes[x]);
  if (!differentTypes.length || !getState().deviceSync.receivers[senderDeviceSyncId]) {
    return;
  }
  const differentVersions = Object.fromEntries(differentTypes.map((x) => [x, versions[x]]));
  enqueueDeviceSyncMessage(db, senderDeviceSyncId, new DeviceSyncRecordVersions(differentVersions));
  dispatch(flushDeviceSyncOutbox());
}

/** Sends the records that the sender is missing. */
export function handleRecordVersions(
  { dispatch, extra: { db } }: DeviceSyncContext,
  { senderDeviceSyncId }: DeviceSyncMessage,
  { versions }: DeviceSyncRecordVersions,
) {
  db.transaction((tx) => queueRecordsToRepair(tx, senderDeviceSyncId, versions));
  dispatch(flushDeviceSyncOutbox());
}

async function hashRecordVersions(
  { extra: { encryptionService } }: DeviceSyncContext,
  versions: Record<DeviceSyncRecordType, RecordVersion[]>,
) {
  const hashes = await Promise.all(
    Object.entries(versions).map(async ([type, records]) => {
      const values = records.map((x) => [x.id, x.changedAt.toEpochMilli(), x.changedBy]);
      return [type, toUrlSafeHexString(await encryptionService.sha256(toJsonBytes(values)))];
    }),
  );
  return Object.fromEntries(hashes) as Record<DeviceSyncRecordType, string>;
}
