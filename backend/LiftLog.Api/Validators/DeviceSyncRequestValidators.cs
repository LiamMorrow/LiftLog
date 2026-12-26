using FluentValidation;
using LiftLog.Lib.Models;

namespace LiftLog.Api.Validators;

public class CreateDeviceSyncDeviceRequestValidator
    : AbstractValidator<CreateDeviceSyncDeviceRequest>
{
    public CreateDeviceSyncDeviceRequestValidator()
    {
        RuleFor(x => x.InboxToken).NotEmpty().Length(64);
    }
}

public class DeleteDeviceSyncDeviceRequestValidator
    : AbstractValidator<DeleteDeviceSyncDeviceRequest>
{
    public DeleteDeviceSyncDeviceRequestValidator()
    {
        RuleFor(x => x.DeviceId).NotEmpty().MaximumLength(40);
        RuleFor(x => x.Secret).NotEmpty().MaximumLength(40);
    }
}

public class PutDeviceSyncMessageRequestValidator : AbstractValidator<PutDeviceSyncMessageRequest>
{
    const int KB = 1024;

    public PutDeviceSyncMessageRequestValidator()
    {
        RuleFor(x => x.ToDeviceId).NotEmpty().MaximumLength(40);
        RuleFor(x => x.InboxToken).NotEmpty().Length(64);
        RuleFor(x => x.EncryptedMessage).NotEmpty();
        RuleFor(x => x.EncryptedMessage.Length)
            .InclusiveBetween(1, 128 * KB)
            .When(x => x.EncryptedMessage != null);
        RuleFor(x => x.ReplaceKey).NotEmpty().MaximumLength(40).When(x => x.ReplaceKey != null);
    }
}

public class GetDeviceSyncMessagesRequestValidator : AbstractValidator<GetDeviceSyncMessagesRequest>
{
    public GetDeviceSyncMessagesRequestValidator()
    {
        RuleFor(x => x.DeviceId).NotEmpty().MaximumLength(40);
        RuleFor(x => x.Secret).NotEmpty().MaximumLength(40);
        RuleFor(x => x.InboxToken).NotEmpty().Length(64);
    }
}

public class AckDeviceSyncMessagesRequestValidator : AbstractValidator<AckDeviceSyncMessagesRequest>
{
    public AckDeviceSyncMessagesRequestValidator()
    {
        RuleFor(x => x.DeviceId).NotEmpty().MaximumLength(40);
        RuleFor(x => x.Secret).NotEmpty().MaximumLength(40);
        RuleFor(x => x.Ids).NotEmpty();
        RuleFor(x => x.Ids.Length).InclusiveBetween(1, 500).When(x => x.Ids != null);
    }
}
