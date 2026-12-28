import { Instant } from '@js-joda/core';
import { FeedApiService } from './feed-api';
import { EncryptionService } from '@liftlog/sync/encryption-service';
import { toJsonBytes } from '@liftlog/models/utils/json-bytes';
import { FeedIdentity, Reaction } from '@liftlog/models/feed-models';
import { RsaPublicKey } from '@liftlog/models/encryption-models';
import { FeedInboxDecryptionService } from './feed-inbox-decryption-service';
import { uuid } from '@liftlog/models/utils/uuid';
import { ApiResult } from '@liftlog/sync/api/api-error';
import {
  InboxDeliveryJSON,
  InboxMessageJSON,
  JsonString,
  toAesKeyJSON,
  toBase64Uint8ArrayJSON,
  toInstantJson,
  toJsonString,
} from '@liftlog/models/storage/versions/latest';
import { OutboxMessage } from '@liftlog/database/feed-outbox';

const MAX_NAME_LENGTH = 100;
const MAX_SHARED_KEYS = 20;

type InboxMessageType = InboxMessageJSON['type'];
type InboxPayload<T extends InboxMessageType> =
  Extract<InboxMessageJSON, { type: T }>['payloadJson'] extends JsonString<infer P> ? P : never;

export interface InboxRecipient {
  id: string;
  publicKey: RsaPublicKey;
}

export class FeedFollowService {
  constructor(
    private feedApiService: FeedApiService,
    private encryptionService: EncryptionService,
  ) {}

  async buildMessage<T extends InboxMessageType>(
    type: T,
    identity: FeedIdentity,
    recipient: InboxRecipient,
    payload: InboxPayload<T>,
    sentAt = Instant.now(),
  ): Promise<OutboxMessage> {
    const messageId = uuid();
    const delivery: InboxDeliveryJSON = { messageId, sentAt: toInstantJson(sentAt) };
    const payloadJson = toJsonString({ ...(payload as object), ...delivery }) as unknown as Extract<
      InboxMessageJSON,
      { type: T }
    >['payloadJson'];
    const unsignedInboxMessage: Omit<InboxMessageJSON, 'signature'> = {
      type,
      payloadJson,
      senderUserId: identity.id,
    };

    const signaturePayload = FeedInboxDecryptionService.getSignaturePayload(unsignedInboxMessage, recipient.id);
    const signature = await this.encryptionService.signRsaPssSha256Async(
      signaturePayload,
      identity.rsaKeyPair.privateKey,
    );
    const messageBytes = toJsonBytes({
      ...unsignedInboxMessage,
      signature: toBase64Uint8ArrayJSON(signature),
    });
    const encryptedMessage = await this.encryptionService.encryptRsaOaepSha256Async(messageBytes, recipient.publicKey);

    return { messageId, recipientId: recipient.id, type, encryptedMessage: encryptedMessage.dataChunks };
  }

  friendRequestMessage(
    identity: FeedIdentity,
    recipient: InboxRecipient,
    recipientShareSecret?: Uint8Array,
  ): Promise<OutboxMessage> {
    return this.buildMessage('FriendRequest', identity, recipient, {
      name: identity.name?.slice(0, MAX_NAME_LENGTH),
      publicKey: toBase64Uint8ArrayJSON(identity.rsaKeyPair.publicKey.spkiPublicKeyBytes),
      shareSecret: recipientShareSecret && toBase64Uint8ArrayJSON(recipientShareSecret),
    });
  }

  friendKeysMessage(
    identity: FeedIdentity,
    recipient: InboxRecipient,
    mySecret: string,
    sentAt?: Instant,
  ): Promise<OutboxMessage> {
    const keys = [identity.aesKey, ...identity.previousAesKeys.map((x) => x.key)].slice(0, MAX_SHARED_KEYS);
    return this.buildMessage(
      'FriendKeys',
      identity,
      recipient,
      { aesKeys: keys.map(toAesKeyJSON), followSecret: mySecret },
      sentAt,
    );
  }

  friendRejectMessage(identity: FeedIdentity, recipient: InboxRecipient): Promise<OutboxMessage> {
    return this.buildMessage('FriendReject', identity, recipient, {});
  }

  unfriendMessage(identity: FeedIdentity, recipient: InboxRecipient): Promise<OutboxMessage> {
    return this.buildMessage('Unfriend', identity, recipient, {});
  }

  reactionMessage(identity: FeedIdentity, recipient: InboxRecipient, reaction: Reaction): Promise<OutboxMessage> {
    return this.buildMessage('Reaction', identity, recipient, reaction.toJSON());
  }

  legacyFollowRejectionMessage(identity: FeedIdentity, recipient: InboxRecipient): Promise<OutboxMessage> {
    return this.buildMessage('FollowResponse', identity, recipient, { response: { type: 'RejectedFollowResponse' } });
  }

  async issueFollowSecretAsync(identity: FeedIdentity): Promise<ApiResult<string>> {
    const followSecret = uuid();
    const result = await this.feedApiService.putUserFollowSecretAsync({
      userId: identity.id,
      password: identity.password,
      followSecret,
    });
    return result.isSuccess() ? ApiResult.success(followSecret) : ApiResult.fromFailure(result);
  }

  async revokeFollowSecretAsync(identity: FeedIdentity, followSecret: string): Promise<ApiResult<void>> {
    return this.feedApiService.deleteUserFollowSecretAsync({
      userId: identity.id,
      password: identity.password,
      followSecret: followSecret,
    });
  }
}
