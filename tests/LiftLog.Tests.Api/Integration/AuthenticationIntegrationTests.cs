using System.Net;
using LiftLog.Api.Authentication;
using LiftLog.Api.Models;
using LiftLog.Api.Service;
using LiftLog.Tests.Api.Integration.Providers;
using Microsoft.AspNetCore.SignalR.Client;

namespace LiftLog.Tests.Api.Integration;

public sealed class AuthenticationApiFactory : ApiFactory
{
    public const string ApiKey = "test-api-key-12345";
    public const string UserHeader = "Remote-User";
    public const string RevenueCatUserId = "test-user-with-pro";

    protected override IReadOnlyDictionary<string, string?> Configuration =>
        new Dictionary<string, string?>
        {
            [AuthConfiguration.ApiKey.ValuePath] = ApiKey,
            [AuthConfiguration.ForwardAuth.UserHeaderPath] = UserHeader,
        };

    protected override void ConfigureServices(IServiceCollection services)
    {
        var chatPlanner = Substitute.For<IAiChatWorkoutPlanner>();
        chatPlanner
            .Introduce(Arg.Any<string>(), Arg.Any<Func<AiChatResponse, Task>>())
            .Returns(async callInfo =>
            {
                var callback = callInfo.ArgAt<Func<AiChatResponse, Task>>(1);
                await callback(new AiChatMessageResponse("Hello! I'm your AI workout planner."));
            });
        services.AddSingleton<IAiChatDirectory>(new MockAiChatDirectory(chatPlanner));

        var purchaseVerification = Substitute.For<IRevenueCatPurchaseVerificationService>();
        purchaseVerification
            .GetUserIdHasProEntitlementAsync(Arg.Any<string>())
            .Returns(callInfo => callInfo.Arg<string>() == RevenueCatUserId);
        services.AddSingleton(purchaseVerification);
    }
}

[ClassDataSource<AuthenticationApiFactory>(Shared = SharedType.PerTestSession)]
public class AuthenticationIntegrationTests(AuthenticationApiFactory factory)
{
    [Test]
    public async Task AiChatHub_WithValidApiKey_ShouldConnect()
    {
        // Arrange
        await using var hubConnection = factory.CreateHubConnection(
            "ai-chat",
            ("X-API-Key", AuthenticationApiFactory.ApiKey)
        );

        // Act
        await hubConnection.StartAsync();

        // Assert
        await Assert.That(hubConnection.State).IsEqualTo(HubConnectionState.Connected);
    }

    [Test]
    public async Task AiChatHub_WithForwardedUser_ShouldConnect()
    {
        // Arrange
        await using var hubConnection = factory.CreateHubConnection(
            "ai-chat",
            (AuthenticationApiFactory.UserHeader, "alice")
        );

        // Act
        await hubConnection.StartAsync();

        // Assert
        await Assert.That(hubConnection.State).IsEqualTo(HubConnectionState.Connected);
    }

    [Test]
    public async Task AiChatHub_WithValidRevenueCatAuth_ShouldConnect()
    {
        // Arrange
        await using var hubConnection = factory.CreateHubConnection(
            "ai-chat",
            ("Authorization", $"RevenueCat {AuthenticationApiFactory.RevenueCatUserId}")
        );

        // Act
        await hubConnection.StartAsync();

        // Assert
        await Assert.That(hubConnection.State).IsEqualTo(HubConnectionState.Connected);
    }

    [Test]
    public async Task AiChatHub_WithoutAuth_ShouldFailToConnect()
    {
        // Arrange
        await using var hubConnection = factory.CreateHubConnection("ai-chat");

        // Act & Assert
        var exception = await Assert.ThrowsAsync<HttpRequestException>(async () =>
            await hubConnection.StartAsync()
        );
        await Assert.That(exception!.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task AiChatHub_WithInvalidApiKey_ShouldFailToConnect()
    {
        // Arrange
        await using var hubConnection = factory.CreateHubConnection(
            "ai-chat",
            ("X-API-Key", "invalid-key")
        );

        // Act & Assert
        var exception = await Assert.ThrowsAsync<HttpRequestException>(async () =>
            await hubConnection.StartAsync()
        );
        await Assert.That(exception!.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task AiChatHub_WithInvalidRevenueCatUserId_ShouldFailToConnect()
    {
        // Arrange
        await using var hubConnection = factory.CreateHubConnection(
            "ai-chat",
            ("Authorization", "RevenueCat invalid-user-id")
        );

        // Act & Assert
        var exception = await Assert.ThrowsAsync<HttpRequestException>(async () =>
            await hubConnection.StartAsync()
        );
        await Assert.That(exception!.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task AiChatHub_WithInvalidAppStore_ShouldFailToConnect()
    {
        // Arrange
        await using var hubConnection = factory.CreateHubConnection(
            "ai-chat",
            ("Authorization", "InvalidStore some-token")
        );

        // Act & Assert
        var exception = await Assert.ThrowsAsync<HttpRequestException>(async () =>
            await hubConnection.StartAsync()
        );
        await Assert.That(exception!.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task AiChatHub_WithMalformedAuthHeader_ShouldFailToConnect()
    {
        // Arrange
        await using var hubConnection = factory.CreateHubConnection(
            "ai-chat",
            ("Authorization", "MalformedHeader")
        );

        // Act & Assert
        var exception = await Assert.ThrowsAsync<HttpRequestException>(async () =>
            await hubConnection.StartAsync()
        );
        await Assert.That(exception!.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    [RequiresAnthropicApiKey]
    public async Task AiChatHub_CanSendAndReceiveMessages_WithValidAuth()
    {
        // Arrange
        await using var hubConnection = factory.CreateHubConnection(
            "ai-chat",
            ("X-API-Key", AuthenticationApiFactory.ApiKey)
        );

        var receivedMessages = new List<AiChatResponse>();
        var messageReceived = new TaskCompletionSource<bool>();

        hubConnection.On<AiChatResponse>(
            "ReceiveMessage",
            message =>
            {
                receivedMessages.Add(message);
                if (message is AiChatMessageResponse)
                {
                    messageReceived.TrySetResult(true);
                }
            }
        );

        await hubConnection.StartAsync();

        // Act
        await hubConnection.InvokeAsync("Introduce", "en-US");

        // Wait for response (with timeout)
        var receivedInTime =
            await Task.WhenAny(messageReceived.Task, Task.Delay(TimeSpan.FromSeconds(30)))
            == messageReceived.Task;

        // Assert
        await Assert.That(receivedInTime).IsTrue();
        await Assert.That(receivedMessages).IsNotEmpty();
        await Assert.That(receivedMessages.Any(m => m is AiChatMessageResponse)).IsTrue();
    }
}
