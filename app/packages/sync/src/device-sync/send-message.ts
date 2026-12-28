import {
  DeviceSyncIdentity,
  DeviceSyncMessage,
  DeviceSyncMessageContents,
  DeviceSyncReceiver,
} from '@liftlog/models/device-sync-models';
import { AesKey } from '@liftlog/models/encryption-models';
import { uuid } from '@liftlog/models/utils/uuid';
import { Instant } from '@js-joda/core';
import { ApiErrorType } from '../api/api-error';
import type { DeviceSyncHost } from './host';

/** `refused` means that the receiver has a new key, or hasn't connected since it got one. */
export type SendMessageResult = 'sent' | 'receiver-gone' | 'rejected' | 'refused' | 'try-again' | 'stopped-syncing';

export async function sendMessage(
  host: DeviceSyncHost,
  receiverDeviceSyncId: string,
  contents: DeviceSyncMessageContents,
  receiverKey: AesKey,
  { replacesMessagesAbout: subject }: { replacesMessagesAbout?: string | undefined } = {},
): Promise<SendMessageResult> {
  const { apiService, encryptionService, logger } = host;
  const ownDeviceSyncId = host.state.get().identity?.deviceSyncId;
  if (!ownDeviceSyncId) {
    return 'stopped-syncing';
  }
  const message = new DeviceSyncMessage(uuid(), ownDeviceSyncId, Instant.now(), contents);
  const inboxToken = await encryptionService.getInboxTokenAsync(receiverKey);
  const encryptedParts = await encryptionService.encryptMessageAsync(message, receiverKey);
  const replaceKey =
    subject && encryptedParts.length === 1
      ? await encryptionService.getReplaceKeyAsync(ownDeviceSyncId, subject, receiverKey)
      : undefined;

  for (const encryptedMessage of encryptedParts) {
    const result = await apiService.putMessageAsync({
      toDeviceId: receiverDeviceSyncId,
      inboxToken,
      encryptedMessage,
      replaceKey,
    });
    if (host.state.get().identity?.deviceSyncId !== ownDeviceSyncId) {
      return 'stopped-syncing';
    }
    if (result.isSuccess()) {
      continue;
    }
    logger.warn(`Could not send a ${contents.type} message`, result.error);
    if (result.error?.type === ApiErrorType.NotFound) {
      host.tasks.forgetReceiver(receiverDeviceSyncId);
      return 'receiver-gone';
    }
    if (result.error?.type === ApiErrorType.Unauthorized) {
      return 'refused';
    }
    return result.error?.type === ApiErrorType.BadRequest ? 'rejected' : 'try-again';
  }
  return 'sent';
}

/** For a device that has already forgotten its receivers. */
export async function sendWithoutRetry(
  { apiService, encryptionService, logger }: DeviceSyncHost,
  identity: DeviceSyncIdentity,
  { deviceSyncId, aesKey }: DeviceSyncReceiver,
  contents: DeviceSyncMessageContents,
) {
  const message = new DeviceSyncMessage(uuid(), identity.deviceSyncId, Instant.now(), contents);
  const inboxToken = await encryptionService.getInboxTokenAsync(aesKey);
  for (const encryptedMessage of await encryptionService.encryptMessageAsync(message, aesKey)) {
    const result = await apiService.putMessageAsync({
      toDeviceId: deviceSyncId,
      inboxToken,
      encryptedMessage,
    });
    if (result.isError()) {
      logger.warn(`Could not send a ${contents.type} message`, result.error);
    }
  }
}
