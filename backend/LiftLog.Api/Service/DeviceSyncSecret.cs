using System.Security.Cryptography;
using System.Text;

namespace LiftLog.Api.Service;

public static class DeviceSyncSecret
{
    public static string Generate() => RandomNumberGenerator.GetHexString(40);

    public static string Hash(string secret) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(secret)));

    public static bool Verify(string secret, string hashedSecret) =>
        CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(secret)),
            Convert.FromHexString(hashedSecret)
        );
}
