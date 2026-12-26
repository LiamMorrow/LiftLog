using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;

namespace LiftLog.Api.Models.DeviceSync;

[Index(nameof(DeviceId), nameof(ReplaceKey), IsUnique = true)]
public class DeviceSyncInboxMessage
{
    public long Id { get; set; }

    public string DeviceId { get; set; } = null!;

    public DeviceSyncEntity Device { get; set; } = null!;

    [MaxLength(40)]
    public string? ReplaceKey { get; set; }

    public byte[] EncryptedMessage { get; set; } = null!;
}
