export interface CreateDeviceSyncDeviceRequest {
  inboxToken: string;
}

export interface CreateDeviceSyncDeviceResponse {
  deviceId: string;
  secret: string;
}

export interface DeleteDeviceSyncDeviceRequest {
  deviceId: string;
  secret: string;
}

export interface PutDeviceSyncMessageRequest {
  toDeviceId: string;
  inboxToken: string;
  encryptedMessage: Uint8Array;
  replaceKey?: string;
}

export interface GetDeviceSyncMessagesRequest {
  deviceId: string;
  secret: string;
  inboxToken: string;
}

export interface DeviceSyncMessageResponse {
  id: number;
  encryptedMessage: Uint8Array;
}

export interface GetDeviceSyncMessagesResponse {
  messages: DeviceSyncMessageResponse[];
  isLastPage: boolean;
}

export interface AckDeviceSyncMessagesRequest {
  deviceId: string;
  secret: string;
  ids: number[];
}
