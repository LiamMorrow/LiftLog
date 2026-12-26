using System.Net;
using LiftLog.Api.Features;
using LiftLog.Tests.Api.Integration.Providers;
using Microsoft.AspNetCore.SignalR;

namespace LiftLog.Tests.Api.Integration;

[ClassDataSource<PostgresApiFactory>(Shared = SharedType.PerTestSession)]
[ClassDataSource<SqliteApiFactory>(Shared = SharedType.PerTestSession)]
public class DeviceSyncHubTests(ApiFactory factory)
{
    [Test]
    public async Task Authenticate_WithTheWrongSecret_IsRejected()
    {
        var bob = await DeviceSyncHelper.CreateDeviceAsync(factory.CreateClient());
        await using var connection = await DeviceSyncHubClient.ConnectAsync(factory);

        await Assert
            .That(() => connection.AuthenticateAsync(bob.DeviceId, "wrong"))
            .Throws<HubException>();
    }

    [Test]
    public async Task PutMessage_IsDeliveredOnlyToTheReceiver_AndStaysInTheInbox()
    {
        var client = factory.CreateClient();
        var alice = await DeviceSyncHelper.CreateDeviceAsync(client);
        var bob = await DeviceSyncHelper.CreateDeviceAsync(client);
        await using var aliceConnection = await DeviceSyncHubClient.ConnectAsync(factory, alice);
        await using var bobConnection = await DeviceSyncHubClient.ConnectAsync(factory, bob);
        byte[] messageForBob = [0x01];
        byte[] messageForAlice = [0x02];

        (
            await DeviceSyncHelper.PutMessageAsync(client, bob, messageForBob)
        ).EnsureSuccessStatusCode();
        (
            await DeviceSyncHelper.PutMessageAsync(client, alice, messageForAlice)
        ).EnsureSuccessStatusCode();
        await Eventually.IsTrueAsync(() =>
            !aliceConnection.Messages.IsEmpty && !bobConnection.Messages.IsEmpty
        );

        var delivered = bobConnection.Messages.Single();
        var inbox = await DeviceSyncHelper.GetMessagesAsync(client, bob);
        await Assert.That(delivered.EncryptedMessage).IsEquivalentTo(messageForBob);
        await Assert.That(inbox.Messages.Single().Id).IsEqualTo(delivered.Id);
        await Assert
            .That(aliceConnection.Messages.Single().EncryptedMessage)
            .IsEquivalentTo(messageForAlice);
    }
}

public class DeviceSyncGatingTests
{
    [Test]
    [Arguments("/device-sync/create")]
    [Arguments("/device-sync-hub/negotiate?negotiateVersion=1")]
    public async Task Post_WithDeviceSyncDisabled_IsLocked(string path)
    {
        await using var host = TestFactoryHelper.CreateTestFactory(
            extraConfiguration: new Dictionary<string, string?>
            {
                [Feature.DeviceSync.EnabledPath()] = "false",
            }
        );

        var response = await host.CreateClient().PostAsync(path, null);

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Locked);
    }
}
