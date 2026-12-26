using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using TUnit.Core.Interfaces;

namespace LiftLog.Tests.Api.Integration.Providers;

/// <summary>
/// One running API host for one configuration. TUnit initializes a shared fixture once, before any test
/// receives the fixture. <see cref="WebApplicationFactory{TEntryPoint}" /> starts its server without a
/// lock, and parallel tests that start the server themselves each get a separate host.
/// </summary>
public abstract class ApiFactory : IAsyncInitializer, IAsyncDisposable
{
    private WebApplicationFactory<Program>? factory;

    public TestServer Server =>
        factory?.Server
        ?? throw new InvalidOperationException($"{GetType().Name} has not been initialized");

    protected abstract IReadOnlyDictionary<string, string?> Configuration { get; }

    protected virtual void ConfigureServices(IServiceCollection services) { }

    public Task InitializeAsync()
    {
        factory = TestFactoryHelper.CreateTestFactory(ConfigureServices, Configuration);
        factory.StartServer();
        return Task.CompletedTask;
    }

    public HttpClient CreateClient() =>
        factory?.CreateClient()
        ?? throw new InvalidOperationException($"{GetType().Name} has not been initialized");

    public virtual async ValueTask DisposeAsync()
    {
        if (factory is not null)
        {
            await factory.DisposeAsync();
        }

        GC.SuppressFinalize(this);
    }
}
