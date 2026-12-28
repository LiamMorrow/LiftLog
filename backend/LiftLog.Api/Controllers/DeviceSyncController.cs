using FluentValidation;
using LiftLog.Api.Db;
using LiftLog.Api.Features;
using LiftLog.Api.Hubs;
using LiftLog.Api.Models.DeviceSync;
using LiftLog.Api.Service;
using LiftLog.Lib.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Visus.Cuid;

namespace LiftLog.Api.Controllers;

[ApiController]
[Route("device-sync")]
[FeatureCheck(Feature.DeviceSync)]
public class DeviceSyncController(
    UserDataContext db,
    IHubContext<DeviceSyncHub, IDeviceSyncClient> deviceSyncHub
) : ControllerBase
{
    private const int MaxMessagesPerFetch = 50;
    private const int MaxMessagesPerInbox = 1000;

    [HttpPost("create")]
    public async Task<IActionResult> CreateDevice(
        CreateDeviceSyncDeviceRequest request,
        [FromServices] IValidator<CreateDeviceSyncDeviceRequest> validator
    )
    {
        var validationResult = await validator.ValidateAsync(request);
        if (!validationResult.IsValid)
        {
            return BadRequest(validationResult.Errors);
        }

        var secret = DeviceSyncSecret.Generate();
        var device = new DeviceSyncEntity
        {
            Id = new Cuid2(24).ToString(),
            HashedSecret = DeviceSyncSecret.Hash(secret),
            HashedInboxToken = DeviceSyncSecret.Hash(request.InboxToken),
        };

        db.DeviceSyncDevices.Add(device);
        await db.SaveChangesAsync();
        return Ok(new CreateDeviceSyncDeviceResponse(DeviceId: device.Id, Secret: secret));
    }

    [HttpPost("delete")]
    public async Task<IActionResult> DeleteDevice(
        DeleteDeviceSyncDeviceRequest request,
        [FromServices] IValidator<DeleteDeviceSyncDeviceRequest> validator
    )
    {
        var validationResult = await validator.ValidateAsync(request);
        if (!validationResult.IsValid)
        {
            return BadRequest(validationResult.Errors);
        }

        var device = await db.DeviceSyncDevices.FindAsync(request.DeviceId);
        if (device == null)
        {
            return NotFound();
        }

        if (!DeviceSyncSecret.Verify(request.Secret, device.HashedSecret))
        {
            return Unauthorized();
        }

        db.DeviceSyncDevices.Remove(device);
        await db.SaveChangesAsync();
        return Ok();
    }

    [HttpPut("inbox")]
    public async Task<IActionResult> PutMessage(
        PutDeviceSyncMessageRequest request,
        [FromServices] IValidator<PutDeviceSyncMessageRequest> validator
    )
    {
        var validationResult = await validator.ValidateAsync(request);
        if (!validationResult.IsValid)
        {
            return BadRequest(validationResult.Errors);
        }

        var device = await db.DeviceSyncDevices.FindAsync(request.ToDeviceId);
        if (device == null)
        {
            return NotFound();
        }

        if (!DeviceSyncSecret.Verify(request.InboxToken, device.HashedInboxToken))
        {
            return Unauthorized();
        }

        await using var transaction = await db.Database.BeginTransactionAsync();
        if (request.ReplaceKey != null)
        {
            await db
                .DeviceSyncInboxMessages.Where(x =>
                    x.DeviceId == request.ToDeviceId && x.ReplaceKey == request.ReplaceKey
                )
                .ExecuteDeleteAsync();
        }

        var messageCount = await db.DeviceSyncInboxMessages.CountAsync(x =>
            x.DeviceId == request.ToDeviceId
        );
        if (messageCount >= MaxMessagesPerInbox)
        {
            return StatusCode(StatusCodes.Status429TooManyRequests);
        }

        var message = new DeviceSyncInboxMessage
        {
            DeviceId = request.ToDeviceId,
            ReplaceKey = request.ReplaceKey,
            EncryptedMessage = request.EncryptedMessage,
        };
        db.DeviceSyncInboxMessages.Add(message);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();

        await deviceSyncHub
            .Clients.Group(DeviceSyncHub.InboxGroup(request.ToDeviceId))
            .ReceiveMessage(new DeviceSyncMessageResponse(message.Id, message.EncryptedMessage));
        return Ok();
    }

    [HttpPost("inbox")]
    public async Task<IActionResult> GetMessages(
        GetDeviceSyncMessagesRequest request,
        [FromServices] IValidator<GetDeviceSyncMessagesRequest> validator
    )
    {
        var validationResult = await validator.ValidateAsync(request);
        if (!validationResult.IsValid)
        {
            return BadRequest(validationResult.Errors);
        }

        var device = await db.DeviceSyncDevices.FindAsync(request.DeviceId);
        if (device == null)
        {
            return NotFound();
        }

        if (!DeviceSyncSecret.Verify(request.Secret, device.HashedSecret))
        {
            return Unauthorized();
        }

        device.HashedInboxToken = DeviceSyncSecret.Hash(request.InboxToken);
        device.LastConnected = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();

        var messages = await db
            .DeviceSyncInboxMessages.Where(x => x.DeviceId == request.DeviceId)
            .OrderBy(x => x.Id)
            .Take(MaxMessagesPerFetch + 1)
            .Select(x => new DeviceSyncMessageResponse(x.Id, x.EncryptedMessage))
            .ToArrayAsync();
        return Ok(
            new GetDeviceSyncMessagesResponse(
                Messages: messages.Take(MaxMessagesPerFetch).ToArray(),
                IsLastPage: messages.Length <= MaxMessagesPerFetch
            )
        );
    }

    [HttpPost("inbox/ack")]
    public async Task<IActionResult> AckMessages(
        AckDeviceSyncMessagesRequest request,
        [FromServices] IValidator<AckDeviceSyncMessagesRequest> validator
    )
    {
        var validationResult = await validator.ValidateAsync(request);
        if (!validationResult.IsValid)
        {
            return BadRequest(validationResult.Errors);
        }

        var device = await db.DeviceSyncDevices.FindAsync(request.DeviceId);
        if (device == null)
        {
            return NotFound();
        }

        if (!DeviceSyncSecret.Verify(request.Secret, device.HashedSecret))
        {
            return Unauthorized();
        }

        await db
            .DeviceSyncInboxMessages.Where(x =>
                x.DeviceId == request.DeviceId && request.Ids.Contains(x.Id)
            )
            .ExecuteDeleteAsync();
        return Ok();
    }
}
