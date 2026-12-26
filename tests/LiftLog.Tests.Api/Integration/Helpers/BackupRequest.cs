using System.Net.Http.Headers;
using System.Text;

namespace LiftLog.Tests.Api.Integration.Helpers;

public static class BackupRequest
{
    public const string ApiKeyHeader = "X-API-Key";

    public static HttpRequestMessage Create(string? apiKey, string payload)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/backup")
        {
            Content = new ByteArrayContent(Encoding.UTF8.GetBytes(payload)),
        };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        if (apiKey is not null)
        {
            request.Headers.TryAddWithoutValidation(ApiKeyHeader, apiKey);
        }
        return request;
    }
}
