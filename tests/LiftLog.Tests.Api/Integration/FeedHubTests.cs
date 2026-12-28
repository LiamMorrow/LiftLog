using System.Net;
using System.Net.Http.Json;
using LiftLog.Api.Features;
using LiftLog.Api.Hubs;
using LiftLog.Lib.Models;
using LiftLog.Tests.Api.Integration.Providers;
using Microsoft.AspNetCore.SignalR;

namespace LiftLog.Tests.Api.Integration;

[ClassDataSource<PostgresApiFactory>(Shared = SharedType.PerTestSession)]
[ClassDataSource<SqliteApiFactory>(Shared = SharedType.PerTestSession)]
public class FeedHubTests(ApiFactory factory)
{
    private static readonly byte[] payload = [0x01, 0x02, 0x03];

    private async Task<(CreateUserResponse User, string Secret)> CreateTrainerAsync(
        HttpClient client
    )
    {
        var user = await FeedHelper.CreateUserAsync(client);
        var secret = Guid.NewGuid().ToString("N");
        await FeedHelper.AddFollowSecretAsync(client, user, secret);
        return (user, secret);
    }

    [Test]
    public async Task Authenticate_WithTheWrongPassword_IsRejected()
    {
        var client = factory.CreateClient();
        var alice = await FeedHelper.CreateUserAsync(client);
        await using var connection = await FeedHubClient.ConnectAsync(factory);

        await Assert
            .That(() => connection.AuthenticateAsync(alice.Id, "wrong"))
            .Throws<HubException>();
    }

    [Test]
    public async Task PublishLive_BeforeAuthenticate_IsRejected()
    {
        await using var connection = await FeedHubClient.ConnectAsync(factory);

        await Assert
            .That(() => connection.PublishLiveAsync(Guid.NewGuid(), payload))
            .Throws<HubException>();
    }

    [Test]
    public async Task PublishLive_WithAnOversizePayload_IsRejected()
    {
        var client = factory.CreateClient();
        var alice = await FeedHelper.CreateUserAsync(client);
        await using var connection = await FeedHubClient.ConnectAsync(factory, alice);

        await Assert
            .That(() =>
                connection.PublishLiveAsync(Guid.NewGuid(), new byte[FeedHub.MaxPayloadBytes + 1])
            )
            .Throws<HubException>();
    }

    [Test]
    public async Task Watch_ReturnsTheCachedFrameAndThenStreamsNewOnes()
    {
        var client = factory.CreateClient();
        var (alice, secret) = await CreateTrainerAsync(client);
        var sessionId = Guid.NewGuid();
        await using var trainer = await FeedHubClient.ConnectAsync(factory, alice);
        await trainer.PublishLiveAsync(sessionId, payload);

        await using var viewer = await FeedHubClient.ConnectAsync(factory);
        var watched = await viewer.WatchAsync(secret, "not-a-secret");

        await Assert.That(watched.Frames).Count().IsEqualTo(1);
        await Assert.That(watched.Frames[0].UserId).IsEqualTo(alice.Id);
        await Assert.That(watched.Frames[0].EventId).IsEqualTo(sessionId);
        await Assert.That(watched.Frames[0].EncryptedEventPayload).IsEquivalentTo(payload);
        await Assert.That(watched.InvalidFollowSecrets).IsEquivalentTo(new[] { "not-a-secret" });

        byte[] updated = [0x09];
        await trainer.PublishLiveAsync(sessionId, updated);
        await Eventually.IsTrueAsync(() => !viewer.Frames.IsEmpty);

        await Assert.That(viewer.Frames.Single().EncryptedEventPayload).IsEquivalentTo(updated);
    }

    [Test]
    public async Task EndLive_BroadcastsAndForgetsTheFrame()
    {
        var client = factory.CreateClient();
        var (alice, secret) = await CreateTrainerAsync(client);
        var sessionId = Guid.NewGuid();
        await using var trainer = await FeedHubClient.ConnectAsync(factory, alice);
        await trainer.PublishLiveAsync(sessionId, payload);
        await using var viewer = await FeedHubClient.ConnectAsync(factory);
        await viewer.WatchAsync(secret);

        await trainer.EndLiveAsync(sessionId);
        await Eventually.IsTrueAsync(() => !viewer.Ended.IsEmpty);

        await Assert.That(viewer.Ended.Single()).IsEqualTo((alice.Id, sessionId));
        var rewatched = await viewer.WatchAsync(secret);
        await Assert.That(rewatched.Frames).IsEmpty();
    }

    [Test]
    public async Task RevokingTheFollowSecret_StopsTheWatcherReceivingFrames()
    {
        var client = factory.CreateClient();
        var (alice, aliceSecret) = await CreateTrainerAsync(client);
        var (bob, bobSecret) = await CreateTrainerAsync(client);
        await using var aliceConnection = await FeedHubClient.ConnectAsync(factory, alice);
        await using var bobConnection = await FeedHubClient.ConnectAsync(factory, bob);
        await using var viewer = await FeedHubClient.ConnectAsync(factory);
        await viewer.WatchAsync(aliceSecret, bobSecret);

        (
            await client.PostAsJsonAsync(
                "/follow-secret/delete",
                new DeleteUserFollowSecretRequest(alice.Id, alice.Password, aliceSecret)
            )
        ).EnsureSuccessStatusCode();
        await aliceConnection.PublishLiveAsync(Guid.NewGuid(), payload);
        await bobConnection.PublishLiveAsync(Guid.NewGuid(), payload);
        await Eventually.IsTrueAsync(() => viewer.Frames.Any(x => x.UserId == bob.Id));

        await Assert.That(viewer.Frames.Select(x => x.UserId)).IsEquivalentTo([bob.Id]);
    }

    [Test]
    public async Task PutInbox_NudgesOnlyTheRecipient()
    {
        var client = factory.CreateClient();
        var alice = await FeedHelper.CreateUserAsync(client);
        var bob = await FeedHelper.CreateUserAsync(client);
        var (carol, carolSecret) = await CreateTrainerAsync(client);
        await using var aliceConnection = await FeedHubClient.ConnectAsync(factory, alice);
        await using var bobConnection = await FeedHubClient.ConnectAsync(factory, bob);
        await using var carolConnection = await FeedHubClient.ConnectAsync(factory, carol);
        await aliceConnection.WatchAsync(carolSecret);
        await bobConnection.WatchAsync(carolSecret);

        (
            await client.PutAsJsonAsync(
                "/inbox",
                new PutInboxMessageRequest(
                    alice.Id,
                    [
                        [0x01],
                    ]
                )
            )
        ).EnsureSuccessStatusCode();
        await carolConnection.PublishLiveAsync(Guid.NewGuid(), payload);
        await Eventually.IsTrueAsync(() =>
            !aliceConnection.Frames.IsEmpty && !bobConnection.Frames.IsEmpty
        );

        await Assert.That(aliceConnection.InboxNudges).IsEqualTo(1);
        await Assert.That(bobConnection.InboxNudges).IsEqualTo(0);
    }
}

public class FeedHubGatingTests
{
    [Test]
    public async Task Negotiate_WithTheFeedDisabled_IsLocked()
    {
        await using var host = TestFactoryHelper.CreateTestFactory(
            extraConfiguration: new Dictionary<string, string?>
            {
                [Feature.Feed.EnabledPath()] = "false",
            }
        );

        var response = await host.CreateClient()
            .PostAsync("/feed-hub/negotiate?negotiateVersion=1", null);

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Locked);
    }
}
