import {
  GetEventsRequest,
  GetEventsResponse,
  CreateUserResponse,
  GetUserResponse,
  PutUserDataRequest,
  PutUserEventRequest,
  GetUsersRequest,
  GetUsersResponse,
  DeleteUserRequest,
  PutInboxMessageRequest,
  GetInboxMessagesRequest,
  GetInboxMessagesResponse,
  AckInboxMessagesRequest,
  PutUserFollowSecretRequest,
  DeleteUserFollowSecretRequest,
  CreateSharedItemRequest,
  CreateSharedItemResponse,
  GetSharedItemResponse,
} from '@liftlog/models/feed-api-models';
import { ApiResult } from '@liftlog/sync/api/api-error';
import { createApiClientOptions } from '@/services/api-client-options';
import { ApiClient, Base64Response, RequestTarget } from '@liftlog/sync/api/api-client';
import type { RootState } from '@/store/store';
import { base64ToUint8Array } from '@liftlog/models/utils/base64';

export class FeedApiService extends ApiClient {
  constructor(getState: () => RootState) {
    super(createApiClientOptions(getState, 'feed'));
  }

  async getUserEventsAsync(request: GetEventsRequest): Promise<ApiResult<GetEventsResponse>> {
    return this.getApiResultAsync(async () => {
      const response = await this.request(`/events`, { method: 'POST', body: request });
      const base64Response = (await response.json()) as Base64Response<GetEventsResponse>;
      return {
        events: base64Response.events.map((event) => ({
          userId: event.userId,
          eventId: event.eventId,
          timestamp: event.timestamp,
          encryptedEventPayload: base64ToUint8Array(event.encryptedEventPayload),
          encryptedEventIV: base64ToUint8Array(event.encryptedEventIV),
          expiry: event.expiry,
        })),
        invalidFollowSecrets: base64Response.invalidFollowSecrets,
      };
    });
  }

  async createUserAsync(): Promise<ApiResult<CreateUserResponse>> {
    return this.getApiResultAsync(async () => {
      const response = await this.request(`/user/create`, { method: 'POST', body: {} });
      return (await response.json()) as Base64Response<CreateUserResponse>;
    });
  }

  async getUserAsync(idOrLookup: string): Promise<ApiResult<GetUserResponse>> {
    return this.getApiResultAsync(async () => {
      const response = await this.request(`/user/${idOrLookup}`);
      const base64Response = (await response.json()) as Base64Response<GetUserResponse>;
      return {
        id: base64Response.id,
        lookup: base64Response.lookup,
        encryptedCurrentPlan: base64Response.encryptedCurrentPlan
          ? base64ToUint8Array(base64Response.encryptedCurrentPlan)
          : undefined,
        encryptedName: base64Response.encryptedName ? base64ToUint8Array(base64Response.encryptedName) : undefined,
        encryptionIV: base64ToUint8Array(base64Response.encryptionIV),
        rsaPublicKey: base64ToUint8Array(base64Response.rsaPublicKey),
        shareTag: base64Response.shareTag ? base64ToUint8Array(base64Response.shareTag) : undefined,
      };
    });
  }

  async putUserDataAsync(request: PutUserDataRequest): Promise<ApiResult<void>> {
    return this.getApiResultAsync(async () => {
      await this.request(`/user`, { method: 'PUT', body: request });
    });
  }

  async putUserEventAsync(request: PutUserEventRequest): Promise<ApiResult<void>> {
    return this.getApiResultAsync(async () => {
      await this.request(`/event`, { method: 'PUT', body: request });
    });
  }

  async getUsersAsync(request: GetUsersRequest): Promise<ApiResult<GetUsersResponse>> {
    return this.getApiResultAsync(async () => {
      const response = await this.request(`/users`, { method: 'POST', body: request });
      const base64Response = (await response.json()) as Base64Response<GetUsersResponse>;
      return {
        users: Object.fromEntries(
          Object.entries(base64Response.users).map(([key, user]) => [
            key,
            {
              id: user.id,
              lookup: user.lookup,
              encryptedCurrentPlan: user.encryptedCurrentPlan
                ? base64ToUint8Array(user.encryptedCurrentPlan)
                : undefined,
              encryptedName: user.encryptedName ? base64ToUint8Array(user.encryptedName) : undefined,
              encryptionIV: base64ToUint8Array(user.encryptionIV),
              rsaPublicKey: base64ToUint8Array(user.rsaPublicKey),
            },
          ]),
        ),
      };
    });
  }

  /** Deletes an account on the feed's backend unless there is a `target`. */
  async deleteUserAsync(request: DeleteUserRequest, target?: RequestTarget): Promise<ApiResult<void>> {
    return this.getApiResultAsync(async () => {
      await this.request(`/user/delete`, { method: 'POST', body: request, target });
    });
  }

  async putInboxMessageAsync(request: PutInboxMessageRequest): Promise<ApiResult<void>> {
    return this.getApiResultAsync(async () => {
      await this.request(`/inbox`, { method: 'PUT', body: request });
    });
  }

  async getInboxMessagesAsync(request: GetInboxMessagesRequest): Promise<ApiResult<GetInboxMessagesResponse>> {
    return this.getApiResultAsync(async () => {
      const response = await this.request(`/inbox`, { method: 'POST', body: request });
      const base64Response = (await response.json()) as Base64Response<GetInboxMessagesResponse>;
      return {
        inboxMessages: base64Response.inboxMessages.map((message) => ({
          id: message.id,
          encryptedMessage: message.encryptedMessage.map((chunk) => base64ToUint8Array(chunk)),
        })),
      };
    });
  }

  async ackInboxMessagesAsync(request: AckInboxMessagesRequest): Promise<ApiResult<void>> {
    return this.getApiResultAsync(async () => {
      await this.request(`/inbox/ack`, { method: 'POST', body: request });
    });
  }

  async putUserFollowSecretAsync(request: PutUserFollowSecretRequest): Promise<ApiResult<void>> {
    return this.getApiResultAsync(async () => {
      await this.request(`/follow-secret`, { method: 'PUT', body: request });
    });
  }

  async deleteUserFollowSecretAsync(request: DeleteUserFollowSecretRequest): Promise<ApiResult<void>> {
    return this.getApiResultAsync(async () => {
      await this.request(`/follow-secret/delete`, { method: 'POST', body: request });
    });
  }

  async postSharedItemAsync(request: CreateSharedItemRequest): Promise<ApiResult<CreateSharedItemResponse>> {
    return this.getApiResultAsync(async () => {
      const response = await this.request(`/shareditem`, { method: 'POST', body: request });
      return (await response.json()) as Base64Response<CreateSharedItemResponse>;
    });
  }

  async getSharedItemAsync(sharedItemId: string): Promise<ApiResult<GetSharedItemResponse>> {
    return this.getApiResultAsync(async () => {
      const response = await this.request(`/shareditem/${sharedItemId}`);
      const base4Response = (await response.json()) as Base64Response<GetSharedItemResponse>;
      return {
        encryptedPayload: {
          iv: {
            value: base64ToUint8Array(base4Response.encryptedPayload.iv.value),
          },
          encryptedPayload: base64ToUint8Array(base4Response.encryptedPayload.encryptedPayload),
        },
        rsaPublicKey: {
          spkiPublicKeyBytes: base64ToUint8Array(base4Response.rsaPublicKey.spkiPublicKeyBytes),
        },
      };
    });
  }
}
