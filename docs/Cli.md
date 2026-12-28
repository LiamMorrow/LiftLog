# CLI

`@liftlog/cli` (`app/packages/cli/`) is the `liftlog` command. It joins [device sync](./DeviceSync.md) as one more device, and keeps a
copy of the workouts, plans and exercises on the computer. The [device sync guide](./DeviceSyncGuide.md) has the steps for users.

## Running it

The CLI needs Node 22.16 or later. Users run `npx @liftlog/cli <command>`.

For development, run these from `app/`. `scripts/build-cli.mjs` builds `packages/cli/dist/liftlog.cjs`, and `npx liftlog` runs that file:

```bash
node scripts/build-cli.mjs
npx liftlog get workouts --latest 5
```

`npm run cli -- <command>` does both, but npm prints two extra lines to stdout. Don't use `npm run cli` in a pipe.

The build has the source of the other `@liftlog` packages and most dependencies in one file. A dependency that is `external` in
`build-cli.mjs` has to be in `dependencies` in `package.json`, and every other dependency belongs in `devDependencies`.

## Commands

| Command        | What it does                                                                    |
| -------------- | ------------------------------------------------------------------------------- |
| `pair`         | Shows a QR code for the device that has the data, and receives the initial sync |
| `sync`         | Fetches changes, sends unsent changes, and runs the daily drift check           |
| `get <type>`   | Prints `workouts`, `plans` or `exercises` as JSON, with filters such as `--exercise` |
| `edit <type>` | Opens records in a text editor, then applies the changes. Has the same filters as `get` |
| `apply <file>` | Shows what the records in a file will change, asks, then saves and sends the changes |
| `undo` | Reverts the last `apply` or `edit` |
| `unpair` | Sends the last changes, and stops syncing this computer |

`liftlog <command> --help` has the options and examples for each command. The help is in `main.ts`, which uses
[Commander](https://github.com/tj/commander.js).

- **Pairing needs a terminal.** The user has to [confirm](./DeviceSync.md#what-protects-pairing) that the other device shows this computer
  as connected.
- **Syncing only happens when `sync` runs.** The server deletes a device that hasn't connected for 90 days, and the computer then has to
  be paired again.
- **Unpairing keeps the data.** The copy on the computer stays readable with `get` until the data directory is deleted. `unpair` needs a
  connection to the server, because it tells the other devices to forget the computer.
- **Self-hosted backends.** Pass `--backend URL`, and `--header "Name: value"` for each header. The other devices have to use the same
  device sync backend.
- **Versions.** The CLI can't read messages from a newer app version. `sync` then asks the user to update the CLI.

## Editing data

`get` prints one JSON object per line, and `apply` reads the same format. `apply` also reads a JSON array of records, which is what `edit`
opens in the editor.

```json
{ "type": "workout", "id": "...", "revision": "61f59753a335", "value": { "version": 7, "date": "2026-12-28" } }
```

The `value` is the JSON of the [latest version](./Migrations.md) of the model. The schemas are in
[`docs/schemas/`](./schemas/): `session/Session.json`, `program-blueprint/ProgramBlueprint.json` and
`exercise-descriptor/ExerciseDescriptor.json`. For a plan, the value is the same as a [`.liftlogplan` file](./PlanFileFormat.md).

This renames an exercise in every workout:

```bash
liftlog get workouts --exercise "pull ups" \
  | jq -c '(.value.recordedExercises[].blueprint | select(.name == "Pull ups") | .name) = "Pull-ups"' > pullups.jsonl
liftlog apply pullups.jsonl
```

- **Confirming.** `apply` needs a terminal to ask in. In a script, add `--yes`. `--dry-run` only shows the changes, compared to the copy on this
  computer, and works offline.
- **Revisions.** The `revision` is a hash of the value that `get` exported. A record that still matches its revision wasn't edited, and is
  skipped. If a record was edited in the file and has also changed on another device, `apply` changes nothing. A record without a revision
  overwrites the current value.
- **Adding and deleting.** A record with a new `id` is added. A `value` of `null` deletes the record.
- **Validation.** `apply` upgrades each value to the latest version, checks the value against the schema, and refuses fields that LiftLog
  wouldn't save. `apply` also refuses values that the app's editors don't allow, such as negative reps, a target whose minimum is above
  its maximum, or a weight without a unit. A weight above 2000 kg and a set of more than 1000 reps are
  refused too. These rules are in `find-problems.ts` in `@liftlog/models`. A problem that the record already had doesn't block an edit.
- **All or nothing.** If one record has a problem, no record is changed.
- **Syncing.** `apply`, `edit` and `undo` sync first, and need a connection to the server. `apply` and `edit` sync again after the user confirms.
- **Undo.** Each `undo` reverts one more `apply` or `edit`. An `undo` can't be undone, and is refused if a record has changed since then.
- **Exercises.** `get exercises` prints custom exercises and edited built-in exercises.
- **Limits.** A workout that is in progress on another device can't be edited, and the active plan can't be deleted.

`record-types.ts` has everything that is specific to a type of record. Add new types there.

## What the CLI leaves out

- **The feed.** The CLI pairs as a [device without the feed](./DeviceSync.md#devices-without-the-feed).
- **The workout in progress.** Live sync is off, and a workout arrives once it is finished.

## Data

The database is `liftlog.db`, in the first of these directories that applies:

1. `$LIFTLOG_HOME`
2. `$XDG_DATA_HOME/liftlog`
3. `~/.local/share/liftlog`

Each directory is a separate device with its own keys, and has to be paired separately. The schema is the same as the [app's](./Storage.md). Only the
current user can open the file, because the database has the device sync keys.

The same directory has the records before and after each `apply` and `edit` in `history/`, for `undo`.

The tables aren't part of the CLI's interface, because they change with the app.

## Troubleshooting

Set `NODE_DEBUG=liftlog` to print the details of failed requests and messages that can't be read.
