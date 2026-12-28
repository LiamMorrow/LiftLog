using Microsoft.EntityFrameworkCore;

namespace LiftLog.Api.Models.DeviceSync;

[Index(nameof(LastConnected))]
public class DeviceSyncEntity
{
    // A Cuid
    public string Id { get; set; } = null!;

    public string HashedSecret { get; set; } = null!;

    public string HashedInboxToken { get; set; } = null!;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset LastConnected { get; set; } = DateTimeOffset.UtcNow;
}
