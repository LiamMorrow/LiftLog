# Docs index

Every doc in this directory, with a one-line description of what it covers. Skim this before starting
work to find the docs relevant to your area, and update it whenever you add, remove, or repurpose a doc.

## Architecture and patterns

- [Storage.md](./Storage.md) - the two on-device storage layers: preferences (`PreferenceService`, one
  file per key) and user data (SQLite via Drizzle). Both are injected into Redux effects via `extra`.
  Covers which to use, how to add to each, the startup hydration order, the SQL / JS / data migration
  order, why transactions must be synchronous, queue tables for network work (outbox and inbox queue),
  the relational session tables, and why Redux holds only the sessions being edited.
- [Migrations.md](./Migrations.md) - the `createMigrations()` chain in `app/packages/models/src/storage/versions/`
  that brings previously-persisted JSON up to the shape the app expects. Sessions on the device are
  relational and change through SQL migrations instead. Read alongside `Storage.md`.
- [WorkoutWorker.md](./WorkoutWorker.md) - the platform-specific, message-driven execution environment
  for an in-progress workout (persistent notifications, background timers, system UI). Redux stays the
  source of truth; the worker is disposable.
- [Storybook.md](./Storybook.md) - on-device Storybook for the foundation components: how to run it, where
  stories live, and the generated `storybook.requires.ts`.

- [Releasing.md](./Releasing.md) - how a release gets to the App Store and Google Play: the release workflows, uploading store screenshots,
  the separate workflow that submits to review and promotes to production, and replacing the iOS signing certificate.
- [TechDebt.md](./TechDebt.md) - the ledger of workarounds for bugs in dependencies: where each lives, why, when
  it can be removed, and how to check removing it is safe. Read the ledger before upgrading a dependency.

## Features

- [FeedProcess.md](./FeedProcess.md) - the opt-in social feed: mutual friends (request, accept, remove),
  the inbox message types, live workouts (what friends see while you train), key rotation, repairing
  friendships that drift out of sync, at-least-once inbox delivery, what is and isn't visible to the
  server, and the end-to-end encryption model (AES-GCM payloads, RSA-PSS signatures).
- [DeviceSyncGuide.md](./DeviceSyncGuide.md) - user guide for device sync: adding a phone, connecting a computer with the CLI, and
  editing data there. The device sync page in the app links to this guide.
- [Cli.md](./Cli.md) - the `liftlog` command, which joins device sync from a computer: pairing, syncing,
  reading and editing data as JSON, undo, the MCP server for AI apps, where the data and keys are stored, and how to build and run the CLI.
- [DeviceSync.md](./DeviceSync.md) - the protocol that syncs one person's devices:
  the keys, pairing by QR code, replacing the new device's data, the initial sync, the message types, how big messages are split, and removing a device.
- [Progression.md](./Progression.md) - how last session's
  numbers carry into today (and why weight carries but reps usually do not), and how the progressive
  overload rules move them. Covers rule order, limits and starting over, rules that can never run, and
  the two ways to set up double progression. Ends with pointers to the code.
- [Deloads.md](./Deloads.md) - deload workouts, how a deload lightens a workout and why deloads never feed
  carry-over.
- [PersonalRecords.md](./PersonalRecords.md) - How personal records for an exercise are calculated
- [PlanFileFormat.md](./PlanFileFormat.md) - the `.liftlogplan` file format, how plans are imported and
  exported, and the Claude skill that authors plan files against the schema.
- [PlaintextExport.md](./PlaintextExport.md) - CSV/JSON export of workout data, including which fields
  are included. Explicitly _not_ a backup mechanism; LiftLog cannot read these files back.
- [CsvImport.md](./CsvImport.md) - user guide for Import from other apps (FitNotes-, StrongLifts-,
  and JEFIT-style CSV); contributor notes at the end. Separate from plaintext export.
- [RemoteBackup.md](./RemoteBackup.md) - the automatic remote backup: the app-side settings, and the contract a self-hosted backup endpoint must satisfy.

## Running your own backend

- [SelfHosting.md](./SelfHosting.md) - quickstart for running your own backend: a copy-paste Docker
  Compose file, how to point the app at it, and the environment variables that switch on the feed,
  remote backup, and AI planner. Pairs with the [backend README](../backend/README.md).
- [Backends.md](./Backends.md) - the app side: creating backends, assigning the feed, AI planner and
  remote backup to different ones, custom headers for API keys and forward auth, and why moving the
  feed destroys the account. Read alongside `SelfHosting.md`.

## Generated

- [schemas/](./schemas) - JSON schemas generated from the app's models: `ai-plan/`, `exercise-descriptor/`,
  `program-blueprint/`, `session/`, `workout-worker/`. Regenerate with `npm run json-schema` from `app/`; never
  hand-edit.
- [img/](./img) - images referenced by the docs above.
