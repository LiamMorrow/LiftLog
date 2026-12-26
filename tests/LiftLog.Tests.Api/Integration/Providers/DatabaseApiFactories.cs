using LiftLog.Api.Db;

namespace LiftLog.Tests.Api.Integration.Providers;

public sealed class PostgresApiFactory : ApiFactory
{
    // In order to work with both CI and a local compose, the connection string stays in appsettings.json.
    protected override IReadOnlyDictionary<string, string?> Configuration =>
        new Dictionary<string, string?> { [DatabaseConfiguration.ProviderPath] = "Postgres" };

    public override string ToString() => "Postgres";
}

public sealed class SqliteApiFactory : ApiFactory
{
    private readonly string databasePath = Path.Combine(
        Path.GetTempPath(),
        $"liftlog-test-{Guid.NewGuid():N}.db"
    );

    /// <summary>
    /// Postgres migrations are applied once per assembly by <see cref="DbMigrate" />. SQLite starts
    /// from an empty file per factory, and migrates on boot instead.
    /// </summary>
    protected override IReadOnlyDictionary<string, string?> Configuration =>
        new Dictionary<string, string?>
        {
            [DatabaseConfiguration.ProviderPath] = "Sqlite",
            [DatabaseConfiguration.ConnectionStringPath] =
                $"Data Source={databasePath};Foreign Keys=True",
            ["SkipDatabaseMigrations"] = "false",
        };

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();

        // WAL leaves sidecar files next to the database.
        foreach (var suffix in new[] { "", "-wal", "-shm" })
        {
            try
            {
                File.Delete(databasePath + suffix);
            }
            catch (IOException) { }
        }
    }

    public override string ToString() => "Sqlite";
}
