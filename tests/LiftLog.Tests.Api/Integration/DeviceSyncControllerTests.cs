using System.Net;
using System.Net.Http.Json;
using LiftLog.Api.Db;
using LiftLog.Api.Models.DeviceSync;
using LiftLog.Lib.Models;
using LiftLog.Tests.Api.Integration.Providers;
using Microsoft.EntityFrameworkCore;

namespace LiftLog.Tests.Api.Integration;

[ClassDataSource<PostgresApiFactory>(Shared = SharedType.PerTestSession)]
[ClassDataSource<SqliteApiFactory>(Shared = SharedType.PerTestSession)]
public class DeviceSyncControllerTests(ApiFactory factory)
{
    private static readonly byte[] firstMessage = [0x01];
    private static readonly byte[] secondMessage = [0x02];

    [Test]
    public async Task PutThenGet_ReturnsTheMessagesInOrder()
    {
        var client = factory.CreateClient();
        var bob = await DeviceSyncHelper.CreateDeviceAsync(client);
        await PutAsync(client, bob, firstMessage);
        await PutAsync(client, bob, secondMessage);

        var inbox = await DeviceSyncHelper.GetMessagesAsync(client, bob);

        await Assert.That(inbox.Messages).Count().IsEqualTo(2);
        await Assert.That(inbox.Messages[0].EncryptedMessage).IsEquivalentTo(firstMessage);
        await Assert.That(inbox.Messages[1].EncryptedMessage).IsEquivalentTo(secondMessage);
        await Assert.That(inbox.IsLastPage).IsTrue();
    }

    [Test]
    public async Task Get_WithMoreThanOnePage_ReturnsTheNextPageOnceTheFirstIsAcknowledged()
    {
        var client = factory.CreateClient();
        var bob = await DeviceSyncHelper.CreateDeviceAsync(client);
        await SeedMessagesAsync(bob, 51);

        var firstPage = await DeviceSyncHelper.GetMessagesAsync(client, bob);
        await DeviceSyncHelper.AckMessagesAsync(
            client,
            bob,
            firstPage.Messages.Select(x => x.Id).ToArray()
        );
        var secondPage = await DeviceSyncHelper.GetMessagesAsync(client, bob);

        await Assert.That(firstPage.Messages).Count().IsEqualTo(50);
        await Assert.That(firstPage.IsLastPage).IsFalse();
        await Assert.That(secondPage.Messages).Count().IsEqualTo(1);
        await Assert.That(secondPage.IsLastPage).IsTrue();
    }

    [Test]
    public async Task Ack_DoesNotDeleteAnotherDevicesMessages()
    {
        var client = factory.CreateClient();
        var alice = await DeviceSyncHelper.CreateDeviceAsync(client);
        var bob = await DeviceSyncHelper.CreateDeviceAsync(client);
        await PutAsync(client, bob, firstMessage);
        var inbox = await DeviceSyncHelper.GetMessagesAsync(client, bob);

        await DeviceSyncHelper.AckMessagesAsync(client, alice, [inbox.Messages.Single().Id]);

        var inboxAfterAck = await DeviceSyncHelper.GetMessagesAsync(client, bob);
        await Assert.That(inboxAfterAck.Messages).Count().IsEqualTo(1);
    }

    [Test]
    public async Task Put_WithAReplaceKey_ReplacesOnlyTheMessageWithThatKey()
    {
        var client = factory.CreateClient();
        var bob = await DeviceSyncHelper.CreateDeviceAsync(client);
        await PutAsync(client, bob, [0x01], replaceKey: "workout");
        await PutAsync(client, bob, [0x02]);
        await PutAsync(client, bob, [0x03], replaceKey: "workout");

        var inbox = await DeviceSyncHelper.GetMessagesAsync(client, bob);

        await Assert
            .That(inbox.Messages.Select(x => x.EncryptedMessage.Single()).ToArray())
            .IsEquivalentTo(new byte[] { 0x02, 0x03 });
    }

    [Test]
    public async Task Put_WithTheWrongInboxToken_IsUnauthorized()
    {
        var client = factory.CreateClient();
        var bob = await DeviceSyncHelper.CreateDeviceAsync(client);

        var response = await DeviceSyncHelper.PutMessageAsync(
            client,
            bob with
            {
                InboxToken = DeviceSyncHelper.CreateInboxToken(),
            },
            firstMessage
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Get_WithANewInboxToken_ReplacesTheOldToken()
    {
        var client = factory.CreateClient();
        var bob = await DeviceSyncHelper.CreateDeviceAsync(client);
        var bobWithNewToken = bob with { InboxToken = DeviceSyncHelper.CreateInboxToken() };

        await DeviceSyncHelper.GetMessagesAsync(client, bobWithNewToken);

        var oldTokenResponse = await DeviceSyncHelper.PutMessageAsync(client, bob, firstMessage);
        var newTokenResponse = await DeviceSyncHelper.PutMessageAsync(
            client,
            bobWithNewToken,
            firstMessage
        );
        await Assert.That(oldTokenResponse.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(newTokenResponse.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task Put_WhenTheInboxIsFull_OnlyAcceptsReplacements()
    {
        var client = factory.CreateClient();
        var bob = await DeviceSyncHelper.CreateDeviceAsync(client);
        await PutAsync(client, bob, firstMessage, replaceKey: "workout");
        await SeedMessagesAsync(bob, 999);

        var newMessage = await DeviceSyncHelper.PutMessageAsync(client, bob, secondMessage);
        var replacement = await DeviceSyncHelper.PutMessageAsync(
            client,
            bob,
            secondMessage,
            replaceKey: "workout"
        );

        await Assert.That(newMessage.StatusCode).IsEqualTo(HttpStatusCode.TooManyRequests);
        await Assert.That(replacement.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task Put_ForAnUnknownDevice_IsNotFound()
    {
        var response = await DeviceSyncHelper.PutMessageAsync(
            factory.CreateClient(),
            new DeviceSyncTestDevice("unknown", "", DeviceSyncHelper.CreateInboxToken()),
            firstMessage
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task EveryAuthenticatedEndpoint_WithTheWrongSecret_IsUnauthorized()
    {
        var client = factory.CreateClient();
        var bob = await DeviceSyncHelper.CreateDeviceAsync(client);

        var get = await client.PostAsJsonAsync(
            "/device-sync/inbox",
            new GetDeviceSyncMessagesRequest(bob.DeviceId, "wrong", bob.InboxToken)
        );
        var ack = await client.PostAsJsonAsync(
            "/device-sync/inbox/ack",
            new AckDeviceSyncMessagesRequest(bob.DeviceId, "wrong", [1])
        );
        var delete = await client.PostAsJsonAsync(
            "/device-sync/delete",
            new DeleteDeviceSyncDeviceRequest(bob.DeviceId, "wrong")
        );

        await Assert.That(get.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(ack.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(delete.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Delete_RemovesTheDeviceAndItsInbox()
    {
        var client = factory.CreateClient();
        var bob = await DeviceSyncHelper.CreateDeviceAsync(client);
        await PutAsync(client, bob, firstMessage);

        (
            await client.PostAsJsonAsync(
                "/device-sync/delete",
                new DeleteDeviceSyncDeviceRequest(bob.DeviceId, bob.Secret)
            )
        ).EnsureSuccessStatusCode();

        var put = await DeviceSyncHelper.PutMessageAsync(client, bob, firstMessage);
        var hasMessages = await WithDbAsync(db =>
            db.DeviceSyncInboxMessages.AnyAsync(x => x.DeviceId == bob.DeviceId)
        );
        await Assert.That(put.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(hasMessages).IsFalse();
    }

    private static async Task PutAsync(
        HttpClient client,
        DeviceSyncTestDevice toDevice,
        byte[] encryptedMessage,
        string? replaceKey = null
    ) =>
        (
            await DeviceSyncHelper.PutMessageAsync(client, toDevice, encryptedMessage, replaceKey)
        ).EnsureSuccessStatusCode();

    private async Task<T> WithDbAsync<T>(Func<UserDataContext, Task<T>> action)
    {
        using var scope = factory.Server.Services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<UserDataContext>());
    }

    private Task SeedMessagesAsync(DeviceSyncTestDevice device, int count) =>
        WithDbAsync(db =>
        {
            db.DeviceSyncInboxMessages.AddRange(
                Enumerable
                    .Range(0, count)
                    .Select(_ => new DeviceSyncInboxMessage
                    {
                        DeviceId = device.DeviceId,
                        EncryptedMessage = firstMessage,
                    })
            );
            return db.SaveChangesAsync();
        });
}
