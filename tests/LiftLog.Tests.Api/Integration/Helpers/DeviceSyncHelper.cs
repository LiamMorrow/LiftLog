using System.Net.Http.Json;
using System.Security.Cryptography;
using LiftLog.Lib.Models;

namespace LiftLog.Tests.Api.Integration.Helpers;

public record DeviceSyncTestDevice(string DeviceId, string Secret, string InboxToken);

public static class DeviceSyncHelper
{
    public static string CreateInboxToken() =>
        RandomNumberGenerator.GetHexString(64, lowercase: true);

    public static async Task<DeviceSyncTestDevice> CreateDeviceAsync(HttpClient client)
    {
        var inboxToken = CreateInboxToken();
        var response = await client.PostAsJsonAsync(
            "/device-sync/create",
            new CreateDeviceSyncDeviceRequest(inboxToken)
        );
        response.EnsureSuccessStatusCode();
        var device = await response.Content.ReadFromJsonAsync<CreateDeviceSyncDeviceResponse>();
        return new DeviceSyncTestDevice(device!.DeviceId, device.Secret, inboxToken);
    }

    public static Task<HttpResponseMessage> PutMessageAsync(
        HttpClient client,
        DeviceSyncTestDevice toDevice,
        byte[] encryptedMessage,
        string? replaceKey = null
    ) =>
        client.PutAsJsonAsync(
            "/device-sync/inbox",
            new PutDeviceSyncMessageRequest(
                toDevice.DeviceId,
                toDevice.InboxToken,
                encryptedMessage,
                replaceKey
            )
        );

    public static async Task<GetDeviceSyncMessagesResponse> GetMessagesAsync(
        HttpClient client,
        DeviceSyncTestDevice device
    )
    {
        var response = await client.PostAsJsonAsync(
            "/device-sync/inbox",
            new GetDeviceSyncMessagesRequest(device.DeviceId, device.Secret, device.InboxToken)
        );
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<GetDeviceSyncMessagesResponse>())!;
    }

    public static async Task AckMessagesAsync(
        HttpClient client,
        DeviceSyncTestDevice device,
        long[] ids
    ) =>
        (
            await client.PostAsJsonAsync(
                "/device-sync/inbox/ack",
                new AckDeviceSyncMessagesRequest(device.DeviceId, device.Secret, ids)
            )
        ).EnsureSuccessStatusCode();
}
