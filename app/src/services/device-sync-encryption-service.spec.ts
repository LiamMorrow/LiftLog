import { DeviceSyncMessage, DeviceSyncRotateKey, PairInvite } from '@liftlog/models/device-sync-models';
import { AnyVersionDeviceSyncMessageJSON } from '@liftlog/models/storage/versions/any';
import { deviceSyncMessageMigrations, pairInviteMigrations } from '@liftlog/models/storage/versions/migrations';
import { DeviceSyncEncryptionService } from '@/services/device-sync-encryption-service';
import { EncryptionService } from '@/services/encryption-service';
import { Instant } from '@js-joda/core';
import { describe, expect, it } from 'vitest';

const encryptionService = new EncryptionService();
const deviceSyncEncryptionService = new DeviceSyncEncryptionService(encryptionService);

describe('DeviceSyncEncryptionService', () => {
  it('decrypts the parts of a message with the key they were encrypted with, and no other key', async () => {
    const [bobKey, otherKey] = await Promise.all([
      encryptionService.generateAesKey(),
      encryptionService.generateAesKey(),
    ]);
    const longDeviceName = 'Phone '.repeat(50_000);
    const message = new DeviceSyncMessage(
      'message-1',
      'alice',
      Instant.parse('2026-12-26T10:00:00Z'),
      new DeviceSyncRotateKey(longDeviceName, otherKey),
    );

    const encryptedParts = await deviceSyncEncryptionService.encryptMessageAsync(message, bobKey);
    const parts = await Promise.all(
      encryptedParts.map((x) => deviceSyncEncryptionService.decryptMessagePartAsync(x, bobKey)),
    );

    expect(encryptedParts.length).toBeGreaterThan(1);
    expect(Math.max(...encryptedParts.map((x) => x.length))).toBeLessThanOrEqual(128 * 1024);
    const json = parts.map((x) => new TextDecoder().decode(x!.data)).join('');
    const decrypted = JSON.parse(json) as AnyVersionDeviceSyncMessageJSON;
    expect(DeviceSyncMessage.fromJSON(deviceSyncMessageMigrations.migrate(decrypted))).toEqual(message);
    expect(await deviceSyncEncryptionService.decryptMessagePartAsync(encryptedParts[0]!, otherKey)).toBeUndefined();
  });

  it('decrypts a pair invite that is longer than one RSA chunk', async () => {
    const { publicKey, privateKey } = await encryptionService.generateRsaKeys();
    const invite = new PairInvite('alice', 'A long device name '.repeat(20), await encryptionService.generateAesKey());

    const encrypted = await deviceSyncEncryptionService.encryptPairInviteAsync(invite, publicKey);
    const decrypted = await deviceSyncEncryptionService.decryptPairInviteAsync(encrypted, privateKey);

    expect(PairInvite.fromJSON(pairInviteMigrations.migrate(decrypted!))).toEqual(invite);
  });

  it('makes tokens and replace keys of the length the server accepts', async () => {
    const key = await encryptionService.generateAesKey();

    expect(await deviceSyncEncryptionService.getInboxTokenAsync(key)).toMatch(/^[0-9a-f]{64}$/);
    expect(await deviceSyncEncryptionService.getReplaceKeyAsync('alice', 'session', key)).toMatch(/^[0-9a-f]{40}$/);
  });
});
