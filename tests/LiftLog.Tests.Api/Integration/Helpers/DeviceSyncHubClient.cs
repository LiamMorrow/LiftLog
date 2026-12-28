using System.Collections.Concurrent;
using LiftLog.Lib.Models;
using LiftLog.Tests.Api.Integration.Providers;
using Microsoft.AspNetCore.SignalR.Client;

namespace LiftLog.Tests.Api.Integration.Helpers;

public sealed class DeviceSyncHubClient : IAsyncDisposable
{
    private readonly HubConnection connection;

    private DeviceSyncHubClient(HubConnection connection)
    {
        this.connection = connection;
        connection.On<DeviceSyncMessageResponse>("ReceiveMessage", Messages.Enqueue);
    }

    public ConcurrentQueue<DeviceSyncMessageResponse> Messages { get; } = new();

    public static async Task<DeviceSyncHubClient> ConnectAsync(ApiFactory factory)
    {
        var client = new DeviceSyncHubClient(factory.CreateHubConnection("device-sync-hub"));
        await client.connection.StartAsync();
        return client;
    }

    public static async Task<DeviceSyncHubClient> ConnectAsync(
        ApiFactory factory,
        DeviceSyncTestDevice device
    )
    {
        var client = await ConnectAsync(factory);
        await client.AuthenticateAsync(device.DeviceId, device.Secret);
        return client;
    }

    public Task AuthenticateAsync(string deviceId, string secret) =>
        connection.InvokeAsync("Authenticate", deviceId, secret);

    public ValueTask DisposeAsync() => connection.DisposeAsync();
}
