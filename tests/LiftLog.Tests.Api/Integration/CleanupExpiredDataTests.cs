using LiftLog.Api.Db;
using LiftLog.Api.Service;
using LiftLog.Tests.Api.Integration.Providers;
using Microsoft.EntityFrameworkCore;

namespace LiftLog.Tests.Api.Integration;

/// <summary>
/// The cleanup deletes rows across the whole database. In order to leave other tests' data alone, this
/// class has its own SQLite host.
/// </summary>
[ClassDataSource<SqliteApiFactory>(Shared = SharedType.None)]
public class CleanupExpiredDataTests(SqliteApiFactory factory)
{
    [Test]
    public async Task Cleanup_DeletesOnlyDevicesThatHaveNotConnectedFor90Days()
    {
        var client = factory.CreateClient();
        var inactive = await DeviceSyncHelper.CreateDeviceAsync(client);
        var active = await DeviceSyncHelper.CreateDeviceAsync(client);
        (
            await DeviceSyncHelper.PutMessageAsync(client, inactive, [0x01])
        ).EnsureSuccessStatusCode();
        using var scope = factory.Server.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<UserDataContext>();
        await SetLastConnectedAsync(db, inactive, DateTimeOffset.UtcNow.AddDays(-91));
        await SetLastConnectedAsync(db, active, DateTimeOffset.UtcNow.AddDays(-89));

        using var cleanup = ActivatorUtilities.CreateInstance<CleanupExpiredDataHostedService>(
            factory.Server.Services
        );
        await cleanup.StartAsync(CancellationToken.None);
        await Eventually.IsTrueAsync(() =>
            !db.DeviceSyncDevices.Any(x => x.Id == inactive.DeviceId)
        );
        await cleanup.StopAsync(CancellationToken.None);

        await Assert.That(await db.DeviceSyncInboxMessages.AnyAsync()).IsFalse();
        await Assert
            .That(await db.DeviceSyncDevices.Select(x => x.Id).SingleAsync())
            .IsEqualTo(active.DeviceId);
    }

    private static Task SetLastConnectedAsync(
        UserDataContext db,
        DeviceSyncTestDevice device,
        DateTimeOffset lastConnected
    ) =>
        db
            .DeviceSyncDevices.Where(x => x.Id == device.DeviceId)
            .ExecuteUpdateAsync(x => x.SetProperty(d => d.LastConnected, lastConnected));
}
