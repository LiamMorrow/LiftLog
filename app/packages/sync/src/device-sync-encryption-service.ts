import { DeviceSyncMessage, DeviceSyncMessagePart, PairInvite } from '@liftlog/models/device-sync-models';
import { AesKey, RsaKeyPair, RsaPrivateKey, RsaPublicKey } from '@liftlog/models/encryption-models';
import { AnyVersionPairInviteJSON } from '@liftlog/models/storage/versions/any';
import { DeviceSyncMessagePartJSON } from '@liftlog/models/storage/versions/latest';
import { EncryptionService } from './encryption-service';
import { fromJsonBytes, toJsonBytes } from '@liftlog/models/utils/json-bytes';
import { toUrlSafeHexString } from './utils/to-url-safe-hex-string';

const RsaChunkLengthBytes = 256;
const ReplaceKeyLength = 40;
// The server accepts 128 KB, and base64 makes the data a third longer.
const MessagePartDataLengthBytes = 90 * 1024;

export class DeviceSyncEncryptionService {
  constructor(private readonly encryptionService: EncryptionService) {}

  /** Other devices encrypt their messages to this key. */
  async generateDecryptionKeyAsync(): Promise<AesKey> {
    return this.encryptionService.generateAesKey();
  }

  /** The public key encrypts the pair invite. */
  async generatePairingKeysAsync(): Promise<RsaKeyPair> {
    return this.encryptionService.generateRsaKeys();
  }

  /** `encryptionKey` is the key that encrypts the messages sent with this token. */
  async getInboxTokenAsync(encryptionKey: AesKey | RsaPublicKey): Promise<string> {
    const keyBytes = 'spkiPublicKeyBytes' in encryptionKey ? encryptionKey.spkiPublicKeyBytes : encryptionKey.value;
    return this.hmacHexAsync(keyBytes, 'device-sync-inbox');
  }

  /** `subject` is a session id or `driftCheck`. */
  async getReplaceKeyAsync(senderDeviceSyncId: string, subject: string, receiverKey: AesKey): Promise<string> {
    const hmac = await this.hmacHexAsync(receiverKey.value, `${senderDeviceSyncId}:${subject}`);
    return hmac.slice(0, ReplaceKeyLength);
  }

  /** Returns the parts to send, in order. */
  async encryptMessageAsync(message: DeviceSyncMessage, receiverKey: AesKey): Promise<Uint8Array[]> {
    const messageBytes = toJsonBytes(message);
    const partCount = Math.ceil(messageBytes.length / MessagePartDataLengthBytes);
    const encryptedParts: Uint8Array[] = [];
    for (let partIndex = 0; partIndex < partCount; partIndex++) {
      const start = partIndex * MessagePartDataLengthBytes;
      const data = messageBytes.slice(start, start + MessagePartDataLengthBytes);
      const part = new DeviceSyncMessagePart(message.messageId, partIndex, partCount, data);
      encryptedParts.push(await this.encryptionService.encryptAesGcmAsync(toJsonBytes(part), receiverKey));
    }
    return encryptedParts;
  }

  /** Returns undefined if the part was not encrypted with this key. */
  async decryptMessagePartAsync(
    encryptedPart: Uint8Array,
    decryptionKey: AesKey,
  ): Promise<DeviceSyncMessagePart | undefined> {
    try {
      const bytes = await this.encryptionService.decryptAesGcmAsync(encryptedPart, decryptionKey);
      return DeviceSyncMessagePart.fromJSON(fromJsonBytes<DeviceSyncMessagePartJSON>(bytes));
    } catch (error) {
      console.warn('Could not decrypt part of a device sync message', error);
      return undefined;
    }
  }

  async encryptPairInviteAsync(invite: PairInvite, publicKey: RsaPublicKey): Promise<Uint8Array> {
    const { dataChunks } = await this.encryptionService.encryptRsaOaepSha256Async(toJsonBytes(invite), publicKey);
    return new Uint8Array(dataChunks.flatMap((chunk) => [...chunk]));
  }

  /** Returns undefined if the invite was not encrypted with the public key of `privateKey`. */
  async decryptPairInviteAsync(
    encryptedInvite: Uint8Array,
    privateKey: RsaPrivateKey,
  ): Promise<AnyVersionPairInviteJSON | undefined> {
    const dataChunks: Uint8Array[] = [];
    for (let i = 0; i < encryptedInvite.length; i += RsaChunkLengthBytes) {
      dataChunks.push(encryptedInvite.slice(i, i + RsaChunkLengthBytes));
    }
    try {
      return fromJsonBytes(await this.encryptionService.decryptRsaOaepSha256Async({ dataChunks }, privateKey));
    } catch (error) {
      console.warn('Could not decrypt a pair invite', error);
      return undefined;
    }
  }

  async hashJsonAsync(value: unknown): Promise<string> {
    return toUrlSafeHexString(await this.encryptionService.sha256(toJsonBytes(value)));
  }

  private async hmacHexAsync(keyBytes: Uint8Array, text: string): Promise<string> {
    return toUrlSafeHexString(await this.encryptionService.hmacSha256Async(keyBytes, new TextEncoder().encode(text)));
  }
}
