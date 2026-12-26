using LiftLog.Api.Db;
using Microsoft.EntityFrameworkCore;

namespace LiftLog.Tests.Api.Integration;

public class DbMigrate
{
    [Before(Assembly)]
    public static async Task Migrate()
    {
        var services = new ServiceCollection();
        services.AddLiftLogDbContexts(TestFactoryHelper.Settings);
        await using var provider = services.BuildServiceProvider();
        await using var scope = provider.CreateAsyncScope();

        await scope.ServiceProvider.GetRequiredService<UserDataContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<RateLimitContext>().Database.MigrateAsync();
    }
}
