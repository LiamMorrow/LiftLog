using LiftLog.Tests.Api.Integration.Providers;
using Microsoft.AspNetCore.SignalR.Client;

namespace LiftLog.Tests.Api.Integration.Helpers;

public static class HubConnectionHelper
{
    public static HubConnection CreateHubConnection(
        this ApiFactory factory,
        string path,
        params (string Name, string Value)[] headers
    )
    {
        var server = factory.Server;
        return new HubConnectionBuilder()
            .WithUrl(
                new Uri(server.BaseAddress, path),
                options =>
                {
                    foreach (var (name, value) in headers)
                    {
                        options.Headers.Add(name, value);
                    }

                    options.HttpMessageHandlerFactory = _ => server.CreateHandler();
                    options.WebSocketFactory = async (context, cancellationToken) =>
                    {
                        var client = server.CreateWebSocketClient();
                        client.ConfigureRequest = request =>
                        {
                            foreach (var (name, value) in headers)
                            {
                                request.Headers[name] = value;
                            }
                        };
                        return await client.ConnectAsync(context.Uri, cancellationToken);
                    };
                }
            )
            .Build();
    }
}
