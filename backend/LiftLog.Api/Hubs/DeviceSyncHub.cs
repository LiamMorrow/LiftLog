using LiftLog.Api.Db;
using LiftLog.Api.Service;
using LiftLog.Lib.Models;
using Microsoft.AspNetCore.SignalR;

namespace LiftLog.Api.Hubs;

public interface IDeviceSyncClient
{
    Task ReceiveMessage(DeviceSyncMessageResponse message);
}

/// <summary>
/// Devices connect to this sync hub when they are either setting up device sync, or have set it up and have live updates on.
/// Whenever inbox messages are sent to them, they are notified automatically
/// </summary>
public class DeviceSyncHub(UserDataContext db) : Hub<IDeviceSyncClient>
{
    public static string InboxGroup(string deviceId) => $"inbox:{deviceId}";

    public async Task Authenticate(string deviceId, string secret)
    {
        var device = await db.DeviceSyncDevices.FindAsync(deviceId);
        if (
            device is null
            || string.IsNullOrEmpty(secret)
            || !DeviceSyncSecret.Verify(secret, device.HashedSecret)
        )
        {
            throw new HubException("Unauthorized");
        }

        device.LastConnected = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();
        await Groups.AddToGroupAsync(Context.ConnectionId, InboxGroup(deviceId));
    }
}
