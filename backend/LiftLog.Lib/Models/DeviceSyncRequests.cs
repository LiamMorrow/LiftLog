namespace LiftLog.Lib.Models;

public record CreateDeviceSyncDeviceRequest(string InboxToken);

public record CreateDeviceSyncDeviceResponse(string DeviceId, string Secret);

public record DeleteDeviceSyncDeviceRequest(string DeviceId, string Secret);

public record PutDeviceSyncMessageRequest(
    string ToDeviceId,
    string InboxToken,
    byte[] EncryptedMessage,
    string? ReplaceKey = null
);

public record GetDeviceSyncMessagesRequest(string DeviceId, string Secret, string InboxToken);

public record DeviceSyncMessageResponse(long Id, byte[] EncryptedMessage);

public record GetDeviceSyncMessagesResponse(DeviceSyncMessageResponse[] Messages, bool IsLastPage);

public record AckDeviceSyncMessagesRequest(string DeviceId, string Secret, long[] Ids);
