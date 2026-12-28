using LiftLog.Api.Db;
using Microsoft.EntityFrameworkCore;

namespace LiftLog.Api.Service;

public class CleanupExpiredDataHostedService(
    IServiceProvider services,
    LiveFeedRegistry liveFeedRegistry,
    ILogger<CleanupExpiredDataHostedService> logger
) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(60);
    private static readonly TimeSpan MaxDeviceSyncInactivity = TimeSpan.FromDays(90);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                liveFeedRegistry.SweepExpired();
                await CleanupAsync(stoppingToken);
                await Task.Delay(Interval, stoppingToken);
            }
        }
        catch (OperationCanceledException) { }
    }

    private async Task CleanupAsync(CancellationToken stoppingToken)
    {
        try
        {
            using var scope = services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<UserDataContext>();
            var now = DateTimeOffset.UtcNow;

            await db.UserEvents.Where(e => e.Expiry < now).ExecuteDeleteAsync(stoppingToken);

            var oldestActiveConnection = now - MaxDeviceSyncInactivity;
            await db
                .DeviceSyncDevices.Where(d => d.LastConnected < oldestActiveConnection)
                .ExecuteDeleteAsync(stoppingToken);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // Deleting expired data is housekeeping. Failing it must not take the API down.
            logger.LogError(e, "Failed to delete expired data");
        }
    }
}
