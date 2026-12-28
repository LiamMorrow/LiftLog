using System.Collections.Concurrent;
using LiftLog.Api.Models;
using LiftLog.Lib.Models;
using LiftLog.Tests.Api.Integration.Providers;
using Microsoft.AspNetCore.SignalR.Client;

namespace LiftLog.Tests.Api.Integration.Helpers;

public sealed class FeedHubClient : IAsyncDisposable
{
    private static readonly byte[] iv = Enumerable.Repeat((byte)0x04, 12).ToArray();

    private readonly HubConnection connection;
    private int inboxNudges;

    private FeedHubClient(HubConnection connection)
    {
        this.connection = connection;
        connection.On<LiveFrame>("LiveFrame", Frames.Enqueue);
        connection.On<Guid, Guid>(
            "LiveEnded",
            (userId, eventId) => Ended.Enqueue((userId, eventId))
        );
        connection.On("InboxNudge", () => Interlocked.Increment(ref inboxNudges));
    }

    public ConcurrentQueue<LiveFrame> Frames { get; } = new();

    public ConcurrentQueue<(Guid UserId, Guid EventId)> Ended { get; } = new();

    public int InboxNudges => Volatile.Read(ref inboxNudges);

    public static async Task<FeedHubClient> ConnectAsync(ApiFactory factory)
    {
        var client = new FeedHubClient(factory.CreateHubConnection("feed-hub"));
        await client.connection.StartAsync();
        return client;
    }

    public static async Task<FeedHubClient> ConnectAsync(
        ApiFactory factory,
        CreateUserResponse user
    )
    {
        var client = await ConnectAsync(factory);
        await client.AuthenticateAsync(user.Id, user.Password);
        return client;
    }

    public Task AuthenticateAsync(Guid userId, string password) =>
        connection.InvokeAsync("Authenticate", userId, password);

    public Task<WatchLiveResponse> WatchAsync(params string[] followSecrets) =>
        connection.InvokeAsync<WatchLiveResponse>("Watch", followSecrets);

    public Task PublishLiveAsync(Guid eventId, byte[] payload) =>
        connection.InvokeAsync("PublishLive", eventId, payload, iv);

    public Task EndLiveAsync(Guid eventId) => connection.InvokeAsync("EndLive", eventId);

    public ValueTask DisposeAsync() => connection.DisposeAsync();
}
