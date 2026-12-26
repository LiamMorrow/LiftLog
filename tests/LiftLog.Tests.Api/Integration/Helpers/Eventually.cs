using System.Runtime.CompilerServices;

namespace LiftLog.Tests.Api.Integration.Helpers;

public static class Eventually
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan PollInterval = TimeSpan.FromMilliseconds(10);

    /// <summary>
    /// Hub messages arrive on the connection's own callbacks, and can still be in flight when the
    /// InvokeAsync that triggered them returns.
    /// </summary>
    public static async Task IsTrueAsync(
        Func<bool> condition,
        [CallerArgumentExpression(nameof(condition))] string? description = null
    )
    {
        using var timeout = new CancellationTokenSource(Timeout);
        while (!condition())
        {
            if (timeout.IsCancellationRequested)
            {
                throw new TimeoutException($"Waited {Timeout.TotalSeconds}s for {description}");
            }

            await Task.Delay(PollInterval);
        }
    }
}
