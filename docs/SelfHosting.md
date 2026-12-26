# Self-hosting LiftLog

The LiftLog backend is entirely self hostable. The app can be configured to point any combination of its remote features at your self hosted backend, or the primary LiftLog backend.
Self hosting enables the remote backup feature, as well as the ability to completely self host your own feeds and AI planner with no paywall necessary.

## Quickstart

Docker is required to run the backend.

To get started with docker compose, create a `docker-compose.yml`:

```yaml
name: liftlog

services:
  api:
    image: ghcr.io/liammorrow/liftlog:api
    ports:
      - "8080:8080"
    environment:
      Database__Provider: Sqlite
      Database__ConnectionString: "Data Source=/var/lib/liftlog/liftlog.db"
    volumes:
      - liftlog_data:/var/lib/liftlog
    restart: unless-stopped

volumes:
  liftlog_data:
```

Then:

```bash
docker compose up -d
curl http://localhost:8080/health   # -> healthy
```

That is a working backend. The schema is created on first boot, and SQLite keeps everything in one
file on the `liftlog_data` volume.

Images are published for `linux/amd64` and `linux/arm64`, so this even works on a Raspberry Pi!

## Pointing the app at the server

Live workouts, the AI planner and device sync use WebSockets (`/feed-hub`, `/ai-chat-v2`,
`/device-sync-hub`). Let the proxy pass WebSocket upgrades through. Caddy and Traefik do this by default; nginx needs the `Upgrade` and
`Connection` headers forwarded.

In the app, go to **Settings → Backends → Add backend** and enter:

| Field   | Value                                                                               |
| ------- | ----------------------------------------------------------------------------------- |
| Name    | Whatever you want to call the backend.                                              |
| URL     | `https://your-host`                                                                 |
| Type    | **LiftLog backend**.                                                                |
| Headers | `X-API-Key` set to your `Auth__ApiKey__Value` , or any other headers you might need |

**Test** calls `GET /features` and reports which features that instance offers. Then assign the feed,
the AI planner and remote backup to the backend.

Two things worth knowing before you switch:

- **Remote backup is not assigned to anything by default.** Remote backup uploads your whole
  database. In order to send that database only where you choose, remote backup stays off until you
  pick a backend for it.
- **Moving the feed deletes your feed account**, including your friends.

[Backends.md](./Backends.md) covers both in full, along with the separate "backup endpoint only"
backend type for bare implementations of the backup protocol.

## Turning features off

Every feature is **on** by default. Turn a feature off with an `Enabled: false` in its configuration
section, and its endpoints answer `423 Locked` instead:

```yaml
Feed__Enabled: "false"
Sharing__Enabled: "false"
Backup__Enabled: "false"
AiPlanner__Enabled: "false"
DeviceSync__Enabled: "false"
```

## Turning on the pieces you want

Beyond the flags above, features must be configured to work.

### Social feed

Nothing to configure. The feed works as soon as the server is running. See [FeedProcess.md](./FeedProcess.md) for a breakdown of the end to end encryption process.

### Authentication

| Method                | Header                                     | Accepted by           |
| --------------------- | ------------------------------------------ | --------------------- |
| `Auth__ApiKey`        | `X-API-Key: <value>`                       | `/backup`, AI planner |
| `Auth__ForwardAuth`   | whatever `UserHeader` names                | `/backup`, AI planner |
| `Auth__PurchaseToken` | `Authorization: Bearer RevenueCat <token>` | AI planner            |

`Auth__PurchaseToken` verifies App Store / Play Store purchases through RevenueCat, which a
self-hosted deployment has no way to issue - so **a shared API key is the method you want**:

```yaml
Auth__ApiKey__Value: some-long-random-key
```

A method with no configuration never authenticates anyone. With no API key set, every request to
`/backup` is rejected with 401.

#### Forward auth

If you already run a single sign-on proxy - Authelia, Authentik, oauth2-proxy, Caddy `forward_auth`,
Traefik `ForwardAuth` - the proxy can authenticate people for you and pass the username along in a header:

```yaml
Auth__ForwardAuth__UserHeader: Remote-User
Auth__ForwardAuth__TrustedProxies: "10.0.0.0/8"
```

Unlike the shared API key, forward auth carries a real identity, so each person's backups land in their own
folder rather than a shared `default` one.

Leaving `UserHeader` unset disables the whole scheme.

### Remote backup

Accepts a `POST /backup` of a `.liftlogbackup.gz` body, authenticated with an `X-API-Key` header
(see [Authentication](#authentication)). See
[RemoteBackup.md](./RemoteBackup.md) for the app-side settings.
Backups can be stored in different locations:

#### Directly on disk

Store backups in a directory. **The directory must already exist** - the server fails to start if the
directory does not exist, so mount a volume straight at the directory:

```yaml
environment:
  Backup__Sink: File
  Auth__ApiKey__Value: some-long-random-key
  Backup__SinkOptions__BackupDirectory: /var/lib/liftlog/backups
volumes:
  - liftlog_backups:/var/lib/liftlog/backups
```

#### S3 Bucket Storage

Any S3-compatible bucket (Cloudflare R2, MinIO, S3 itself):

```yaml
Backup__Sink: S3
Auth__ApiKey__Value: some-long-random-key
Backup__SinkOptions__BucketName: liftlog-backups
Backup__SinkOptions__Region: ap-southeast-2
```

For a service other than AWS, such as Cloudflare R2, also set the endpoint and credentials:

```yaml
Backup__SinkOptions__ServiceUrl: https://<account-id>.r2.cloudflarestorage.com
Backup__SinkOptions__Region: auto
Backup__SinkOptions__AccessKeyId: ...
Backup__SinkOptions__SecretAccessKey: ...
```

### AI planner

Bring your own Anthropic API key. The planner calls a paid API on your own account.

```yaml
AiPlanner__AnthropicApiKey: sk-ant-...
Auth__ApiKey__Value: some-long-random-key
```

`AiPlanner__AnthropicModelId` overrides the model, defaulting to `claude-sonnet-4-6`.

#### Using a different provider (OpenRouter via LiteLLM)

> Community-contributed and best-effort. This is not officially supported.

The API builds its Anthropic client without setting a base URL, so the SDK honours the
`ANTHROPIC_BASE_URL` environment variable. Point it at anything that speaks Anthropic's
`/v1/messages` format. A [LiteLLM](https://docs.litellm.ai/) proxy can translate that to
[OpenRouter](https://openrouter.ai/) or another provider, which makes it possible to run the planner
on OpenRouter's free models. No LiftLog code changes are needed.

Add a `litellm` service next to the API and aim the API at it. `AiPlanner__AnthropicApiKey` is then
the LiteLLM master key, not an Anthropic key:

```yaml
services:
  api:
    image: ghcr.io/liammorrow/liftlog:api
    environment:
      Database__Provider: Sqlite
      Database__ConnectionString: "Data Source=/var/lib/liftlog/liftlog.db"
      Auth__ApiKey__Value: ${LIFTLOG_API_KEY}
      AiPlanner__AnthropicApiKey: ${LITELLM_MASTER_KEY}
      ANTHROPIC_BASE_URL: "http://litellm:4000"
    volumes:
      - liftlog_data:/var/lib/liftlog
    depends_on:
      - litellm

  litellm:
    image: ghcr.io/berriai/litellm:main-stable
    restart: unless-stopped
    environment:
      LITELLM_MASTER_KEY: ${LITELLM_MASTER_KEY}
      OPENROUTER_API_KEY: ${OPENROUTER_API_KEY}
    volumes:
      - ./litellm-config.yaml:/app/config.yaml:ro
    command: ["--config", "/app/config.yaml", "--port", "4000"]

volumes:
  liftlog_data:
```

`litellm-config.yaml`:

```yaml
model_list:
  - model_name: claude-sonnet-4-6 # must match AiPlanner__AnthropicModelId
    litellm_params:
      model: openrouter/nvidia/nemotron-3-ultra-550b-a55b:free
      api_key: os.environ/OPENROUTER_API_KEY
  - model_name: claude-sonnet-4-6-fallback-1
    litellm_params:
      model: openrouter/nvidia/nemotron-3-super-120b-a12b:free
      api_key: os.environ/OPENROUTER_API_KEY

router_settings:
  fallbacks:
    - claude-sonnet-4-6: ["claude-sonnet-4-6-fallback-1"]
  cooldown_time: 30
```

Caveats:

- OpenRouter's free models are rate limited (typically around 20 requests/minute and 200/day) and
  sometimes return `provider_unavailable` under load. The `fallbacks` block makes LiteLLM try the
  next model instead of failing.
- Free models follow the planner's tool-calling JSON schema less reliably than Claude. Larger
  reasoning models do better, but expect the occasional malformed plan.
- Model names and free-tier limits change often. Check OpenRouter for what is currently available.

## Using Postgres instead

SQLite is the right default for one household. Switch to Postgres if you expect real traffic:

```yaml
services:
  api:
    image: ghcr.io/liammorrow/liftlog:api
    ports:
      - "8080:8080"
    environment:
      Database__Provider: Postgres
      Database__ConnectionString: "Host=postgres;Port=5432;Database=liftlog;Username=postgres;Password=CHANGE_ME"
    depends_on:
      postgres:
        condition: service_healthy
    restart: unless-stopped

  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: CHANGE_ME
      POSTGRES_DB: liftlog
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d liftlog"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

volumes:
  postgres_data:
```

There is no migration path between the two providers - pick one before you have data worth keeping.

## Reference

Configuration uses standard ASP.NET Core binding, so any `Section:Key` from the
[backend README](../backend/README.md) becomes `Section__Key` as an environment variable.

| Variable                            | Default             | What it does                                  |
| ----------------------------------- | ------------------- | --------------------------------------------- |
| `Feed__Enabled`                     | `true`              | `false` makes the feed endpoints return 423.  |
| `Sharing__Enabled`                  | `true`              | `false` makes the share endpoints return 423. |
| `Backup__Enabled`                   | `true`              | `false` makes `/backup` return 423.           |
| `AiPlanner__Enabled`                | `true`              | `false` makes the AI chat routes return 423.  |
| `DeviceSync__Enabled`               | `true`              | `false` makes device sync return 423.         |
| `Database__Provider`                | `Postgres`          | `Sqlite` or `Postgres`.                       |
| `Database__ConnectionString`        | none (required)     | Connection string for the chosen provider.    |
| `SkipDatabaseMigrations`            | `false`             | Set `true` to apply migrations yourself.      |
| `Auth__ApiKey__Value`               | none                | Value the app must send as `X-API-Key`.       |
| `Auth__ForwardAuth__UserHeader`     | none                | Proxy header holding the username.            |
| `Auth__ForwardAuth__TrustedProxies` | none                | CIDRs the identity header is accepted from.   |
| `Backup__Sink`                      | none                | `File` or `S3`.                               |
| `AiPlanner__AnthropicApiKey`        | none                | Anthropic key the planner calls with.         |
| `AiPlanner__AnthropicModelId`       | `claude-sonnet-4-6` | Overrides the model.                          |

The container listens on port `8080`, runs as a non-root user, and uses `/var/lib/liftlog` as its
data directory. Health check: `GET /health`.

## Upgrading

```bash
docker compose pull && docker compose up -d
```

## Building the image yourself

Build **from the repository root** - the API embeds `docs/schemas/ai-plan/AiPlan.json`, so a
`backend/` build context is not enough:

```bash
docker build -f backend/Dockerfile -t liftlog-api .
```

For local development on the backend itself, use the compose stack in
[`backend/LiftLog.Api/`](../backend/LiftLog.Api/docker-compose.yml), which builds from source.
