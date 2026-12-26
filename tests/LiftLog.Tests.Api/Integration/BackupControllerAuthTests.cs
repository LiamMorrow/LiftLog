using System.Net;
using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using LiftLog.Api.Authentication;
using LiftLog.Api.Service.Backup;
using LiftLog.Tests.Api.Integration.Providers;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace LiftLog.Tests.Api.Integration;

public class BackupApiFactory : ApiFactory
{
    public const string ApiKey = "test-backup-api-key-12345";

    public RecordingBackupSink Sink { get; } = new();

    protected override IReadOnlyDictionary<string, string?> Configuration =>
        new Dictionary<string, string?> { [AuthConfiguration.ApiKey.ValuePath] = ApiKey };

    protected override void ConfigureServices(IServiceCollection services) =>
        services.AddSingleton<IBackupSink>(Sink);
}

public sealed class UnconfiguredApiKeyApiFactory : BackupApiFactory
{
    protected override IReadOnlyDictionary<string, string?> Configuration =>
        new Dictionary<string, string?> { [AuthConfiguration.ApiKey.ValuePath] = "" };
}

public sealed class NoBackupSinkApiFactory : BackupApiFactory
{
    protected override void ConfigureServices(IServiceCollection services) { }
}

public sealed class NamelessPrincipalApiFactory : BackupApiFactory
{
    protected override void ConfigureServices(IServiceCollection services)
    {
        base.ConfigureServices(services);
        services.AddTransient<NamelessApiKeyAuthenticationHandler>();
        services.PostConfigure<AuthenticationOptions>(options =>
            options.SchemeMap[ApiKeyAuthenticationSchemeOptions.SchemeName].HandlerType =
                typeof(NamelessApiKeyAuthenticationHandler)
        );
    }
}

[ClassDataSource<BackupApiFactory>(Shared = SharedType.PerTestSession)]
public class BackupControllerAuthTests(BackupApiFactory factory)
{
    private RecordedBackup? UploadOf(string payload) =>
        factory.Sink.Uploads.SingleOrDefault(x => Encoding.UTF8.GetString(x.Contents) == payload);

    [Test]
    public async Task Post_WithValidApiKey_UploadsBodyUnderAuthenticatedUserName()
    {
        var client = factory.CreateClient();

        var response = await client.SendAsync(
            BackupRequest.Create(BackupApiFactory.ApiKey, "payload-valid-key")
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        var upload = UploadOf("payload-valid-key");
        await Assert.That(upload).IsNotNull();
        await Assert.That(upload!.BackupName).IsNotNull();
        await Assert.That(upload.BackupName).IsEqualTo("default");
    }

    [Test]
    public async Task Post_WithoutContentLength_IsLengthRequiredAndDoesNotUpload()
    {
        var client = factory.CreateClient();
        var request = BackupRequest.Create(BackupApiFactory.ApiKey, "payload-no-length");
        request.Headers.TransferEncodingChunked = true;

        var response = await client.SendAsync(request);

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.LengthRequired);
        await Assert.That(UploadOf("payload-no-length")).IsNull();
    }

    [Test]
    public async Task Post_WithoutApiKeyHeader_IsUnauthorizedAndDoesNotUpload()
    {
        var client = factory.CreateClient();

        var response = await client.SendAsync(
            BackupRequest.Create(apiKey: null, "payload-no-header")
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(UploadOf("payload-no-header")).IsNull();
    }

    [Test]
    public async Task Post_WithEmptyApiKeyHeader_IsUnauthorizedAndDoesNotUpload()
    {
        var client = factory.CreateClient();

        var response = await client.SendAsync(BackupRequest.Create("", "payload-empty-key"));

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(UploadOf("payload-empty-key")).IsNull();
    }

    [Test]
    public async Task Post_WithIncorrectApiKey_IsUnauthorizedAndDoesNotUpload()
    {
        var client = factory.CreateClient();

        var response = await client.SendAsync(
            BackupRequest.Create("not-the-api-key", "payload-wrong-key")
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(UploadOf("payload-wrong-key")).IsNull();
    }

    [Test]
    [Arguments("TEST-BACKUP-API-KEY-12345")]
    [Arguments(" test-backup-api-key-12345")]
    [Arguments("test-backup-api-key-12345 ")]
    [Arguments("test-backup-api-key-1234")]
    [Arguments("test-backup-api-key-123456")]
    public async Task Post_WithNearMissApiKey_IsUnauthorized(string apiKey)
    {
        var client = factory.CreateClient();

        var response = await client.SendAsync(
            BackupRequest.Create(apiKey, $"payload-near-miss-{apiKey}")
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(UploadOf($"payload-near-miss-{apiKey}")).IsNull();
    }

    [Test]
    public async Task Post_WithApiKeyInAuthorizationHeaderInstead_IsUnauthorized()
    {
        var client = factory.CreateClient();
        var request = BackupRequest.Create(apiKey: null, "payload-auth-header");
        request.Headers.TryAddWithoutValidation(
            "Authorization",
            $"Bearer {BackupApiFactory.ApiKey}"
        );

        var response = await client.SendAsync(request);

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(UploadOf("payload-auth-header")).IsNull();
    }

    [Test]
    public async Task Post_WithValidPurchaseTokenButNoApiKey_IsUnauthorized()
    {
        var client = factory.CreateClient();
        var request = BackupRequest.Create(apiKey: null, "payload-purchase-token");
        request.Headers.TryAddWithoutValidation("Authorization", "Web test-web-auth-key-12345");

        var response = await client.SendAsync(request);

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(UploadOf("payload-purchase-token")).IsNull();
    }

    [Test]
    public async Task Post_WithValidApiKeyAndGarbagePurchaseToken_StillUploads()
    {
        var client = factory.CreateClient();
        var request = BackupRequest.Create(BackupApiFactory.ApiKey, "payload-mixed-auth");
        request.Headers.TryAddWithoutValidation("Authorization", "Web nonsense");

        var response = await client.SendAsync(request);

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(UploadOf("payload-mixed-auth")).IsNotNull();
    }
}

[ClassDataSource<UnconfiguredApiKeyApiFactory>(Shared = SharedType.PerTestSession)]
public class BackupControllerUnconfiguredApiKeyTests(UnconfiguredApiKeyApiFactory factory)
{
    [Test]
    [Arguments(null)]
    [Arguments("")]
    [Arguments("any-key")]
    public async Task Post_WhenNoApiKeyIsConfigured_IsUnauthorized(string? apiKey)
    {
        var client = factory.CreateClient();

        var response = await client.SendAsync(BackupRequest.Create(apiKey, "payload-unconfigured"));

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(factory.Sink.Uploads).IsEmpty();
    }
}

[ClassDataSource<NoBackupSinkApiFactory>(Shared = SharedType.PerTestSession)]
public class BackupControllerNoSinkTests(NoBackupSinkApiFactory factory)
{
    [Test]
    public async Task Post_WithValidApiKeyButNoSinkConfigured_IsUnprocessableEntity()
    {
        var client = factory.CreateClient();

        var response = await client.SendAsync(
            BackupRequest.Create(BackupApiFactory.ApiKey, "payload-no-sink")
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.UnprocessableEntity);
    }

    [Test]
    public async Task Post_WithoutApiKeyAndNoSinkConfigured_IsUnauthorized()
    {
        var client = factory.CreateClient();

        var response = await client.SendAsync(
            BackupRequest.Create(apiKey: null, "payload-no-sink-anon")
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }
}

internal sealed class NamelessApiKeyAuthenticationHandler(
    IOptionsMonitor<ApiKeyAuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder
) : AuthenticationHandler<ApiKeyAuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (
            !Request.Headers.TryGetValue(BackupRequest.ApiKeyHeader, out var value)
            || value.FirstOrDefault() != Options.ApiKey
        )
        {
            return Task.FromResult(AuthenticateResult.Fail("X-API-Key incorrect"));
        }

        var principal = new ClaimsPrincipal(new ClaimsIdentity([], Scheme.Name));
        return Task.FromResult(
            AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme.Name))
        );
    }
}

[ClassDataSource<NamelessPrincipalApiFactory>(Shared = SharedType.PerTestSession)]
public class BackupControllerNamelessPrincipalTests(NamelessPrincipalApiFactory factory)
{
    [Test]
    public async Task Post_WhenAuthenticatedPrincipalHasNoName_IsUnauthorizedAndDoesNotUpload()
    {
        var client = factory.CreateClient();

        var response = await client.SendAsync(
            BackupRequest.Create(BackupApiFactory.ApiKey, "payload-nameless")
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(factory.Sink.Uploads).IsEmpty();
    }

    [Test]
    public async Task Post_WhenAuthenticationFails_IsUnauthorizedAndDoesNotUpload()
    {
        var client = factory.CreateClient();

        var response = await client.SendAsync(
            BackupRequest.Create("wrong-key", "payload-nameless-bad-key")
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(factory.Sink.Uploads).IsEmpty();
    }
}
