using System.Net;
using LiftLog.Api.Features;
using LiftLog.Api.Models;
using LiftLog.Tests.Api.Integration.Providers;

namespace LiftLog.Tests.Api.Integration;

[ClassDataSource<PostgresApiFactory>(Shared = SharedType.PerTestSession)]
public class FeaturesControllerTests(PostgresApiFactory factory)
{
    private static async Task<FeaturesResponse> GetFeaturesAsync(HttpClient client)
    {
        var response = await client.GetAsync("/features");
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        var features = await response.Content.ReadFromJsonAsync<FeaturesResponse>();
        await Assert.That(features).IsNotNull();
        return features!;
    }

    [Test]
    public async Task Get_ByDefault_ReportsEveryFeatureEnabled()
    {
        var features = await GetFeaturesAsync(factory.CreateClient());

        await Assert.That(features).IsEqualTo(new FeaturesResponse(true, true, true, true, true));
    }

    [Test]
    [Arguments(Feature.Feed)]
    [Arguments(Feature.Sharing)]
    [Arguments(Feature.AiPlanner)]
    [Arguments(Feature.Backup)]
    [Arguments(Feature.DeviceSync)]
    public async Task Get_WithOneFeatureDisabled_ReportsOnlyThatFeatureOff(Feature disabled)
    {
        await using var host = TestFactoryHelper.CreateTestFactory(
            extraConfiguration: new Dictionary<string, string?>
            {
                [disabled.EnabledPath()] = "false",
            }
        );

        var features = await GetFeaturesAsync(host.CreateClient());

        await Assert.That(features.Feed).IsEqualTo(disabled != Feature.Feed);
        await Assert.That(features.Sharing).IsEqualTo(disabled != Feature.Sharing);
        await Assert.That(features.AiPlanner).IsEqualTo(disabled != Feature.AiPlanner);
        await Assert.That(features.Backup).IsEqualTo(disabled != Feature.Backup);
        await Assert.That(features.DeviceSync).IsEqualTo(disabled != Feature.DeviceSync);
    }

    // The point of the endpoint: a client can ask what an instance offers before it has credentials
    // for any of it.
    [Test]
    public async Task Get_WithoutCredentials_IsNotChallenged()
    {
        var response = await factory.CreateClient().GetAsync("/features");

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }
}
