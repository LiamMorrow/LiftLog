import type { DeviceSyncIdentity } from '@liftlog/models/device-sync-models';
import type { RsaPublicKey } from '@liftlog/models/encryption-models';
import type { DeviceSyncHost } from './host';

export async function registerDevice(
  { apiService, encryptionService, logger }: DeviceSyncHost,
  name: string,
  inviteKey?: RsaPublicKey,
): Promise<DeviceSyncIdentity | undefined> {
  const decryptionKey = await encryptionService.generateDecryptionKeyAsync();
  const result = await apiService.createDeviceAsync({
    inboxToken: await encryptionService.getInboxTokenAsync(inviteKey ?? decryptionKey),
  });
  if (!result.isSuccess()) {
    logger.warn('Could not register this device for device sync', result.error);
    return undefined;
  }
  return { deviceSyncId: result.data.deviceId, name, secret: result.data.secret, decryptionKey };
}

export async function deleteRegistration(
  { apiService, logger }: DeviceSyncHost,
  identity: DeviceSyncIdentity | undefined,
) {
  if (!identity) {
    return;
  }
  const result = await apiService.deleteDeviceAsync({ deviceId: identity.deviceSyncId, secret: identity.secret });
  if (result.isError()) {
    logger.warn('Could not delete the device sync registration. The server deletes it after 90 days', result.error);
  }
}
