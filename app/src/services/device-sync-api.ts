import {
  AckDeviceSyncMessagesRequest,
  CreateDeviceSyncDeviceRequest,
  CreateDeviceSyncDeviceResponse,
  DeleteDeviceSyncDeviceRequest,
  GetDeviceSyncMessagesRequest,
  GetDeviceSyncMessagesResponse,
  PutDeviceSyncMessageRequest,
} from '@liftlog/models/device-sync-api-models';
import { ApiResult } from '@/services/api-error';
import { BackendApiService, Base64Response } from '@/services/backend-api-service';
import type { RootState } from '@/store/store';
import { base64ToUint8Array } from '@liftlog/models/utils/base64';

export class DeviceSyncApiService extends BackendApiService {
  constructor(getState: () => RootState) {
    super(getState, 'deviceSync');
  }

  async createDeviceAsync(request: CreateDeviceSyncDeviceRequest): Promise<ApiResult<CreateDeviceSyncDeviceResponse>> {
    return this.getApiResultAsync(async () => {
      const response = await this.request(`/device-sync/create`, { method: 'POST', body: request });
      return (await response.json()) as CreateDeviceSyncDeviceResponse;
    });
  }

  async deleteDeviceAsync(request: DeleteDeviceSyncDeviceRequest): Promise<ApiResult<void>> {
    return this.getApiResultAsync(async () => {
      await this.request(`/device-sync/delete`, { method: 'POST', body: request });
    });
  }

  async putMessageAsync(request: PutDeviceSyncMessageRequest): Promise<ApiResult<void>> {
    return this.getApiResultAsync(async () => {
      await this.request(`/device-sync/inbox`, { method: 'PUT', body: request });
    });
  }

  async getMessagesAsync(request: GetDeviceSyncMessagesRequest): Promise<ApiResult<GetDeviceSyncMessagesResponse>> {
    return this.getApiResultAsync(async () => {
      const response = await this.request(`/device-sync/inbox`, { method: 'POST', body: request });
      const { messages, isLastPage } = (await response.json()) as Base64Response<GetDeviceSyncMessagesResponse>;
      return {
        messages: messages.map(({ id, encryptedMessage }) => ({
          id,
          encryptedMessage: base64ToUint8Array(encryptedMessage),
        })),
        isLastPage,
      };
    });
  }

  async ackMessagesAsync(request: AckDeviceSyncMessagesRequest): Promise<ApiResult<void>> {
    return this.getApiResultAsync(async () => {
      await this.request(`/device-sync/inbox/ack`, { method: 'POST', body: request });
    });
  }
}
