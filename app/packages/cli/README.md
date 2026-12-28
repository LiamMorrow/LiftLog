# @liftlog/cli

Read and edit your [LiftLog](https://github.com/LiamMorrow/LiftLog) workouts, plans and exercises from the command line, or let Claude and
other AI apps do it.

The CLI joins LiftLog's device sync as one more device. Your computer gets its own copy of your data, and the changes you make on the
computer are sent to your phone. Everything is end-to-end encrypted between your devices.

## Get started

You need [Node](https://nodejs.org) 22.16 or later, and the LiftLog app on your phone.

```bash
npx @liftlog/cli pair
```

Scan the code in the terminal with the camera app on your phone, and follow the steps on both devices.

To use the shorter `liftlog` command, as in the examples below, install the package with `npm install -g @liftlog/cli`.

## Commands

| Command        | What it does                                         |
| -------------- | ---------------------------------------------------- |
| `pair`         | Connect this computer to a device that has your data |
| `sync`         | Send and receive changes                             |
| `get <type>`   | Print `workouts`, `plans` or `exercises` as JSON     |
| `edit <type>`  | Edit workouts, plans or exercises in a text editor   |
| `apply <file>` | Apply the changes in a file                          |
| `undo`         | Revert the last `apply` or `edit`                    |
| `unpair`       | Stop syncing this computer                           |
| `mcp`          | Let Claude and other AI apps read and edit your data |

Add `--help` to any command to see its options and examples.

## Examples

Print your last 5 workouts:

```bash
liftlog get workouts --latest 5
```

Edit your active plan in a text editor:

```bash
liftlog edit plans --active
```

Change many workouts at once:

```bash
liftlog get workouts --exercise "bench press" --output bench.jsonl
# Edit bench.jsonl
liftlog apply bench.jsonl
```

`edit` and `apply` show what will change, and ask you to confirm. `undo` reverts the last change on all of your devices.

## Use Claude or another AI app

Pair the computer first. For Claude Code, run this:

```bash
claude mcp add --scope user liftlog -- npx -y @liftlog/cli@latest mcp
```

For another app, add this to its MCP settings:

```json
{ "mcpServers": { "liftlog": { "command": "npx", "args": ["-y", "@liftlog/cli@latest", "mcp"] } } }
```

You can then ask questions such as "how has my squat changed this year?", or ask for changes such as renaming an exercise in every workout.

The AI app sends the workouts, plans and exercises that it reads to its AI provider. Check the changes that the app shows you before you
accept them.

## Your data

- The data is in `~/.local/share/liftlog`. Set `LIFTLOG_HOME` to use another directory.
- The copy on the computer isn't encrypted. Only pair a computer that you trust.
- Your feed account isn't copied to the computer.
- A computer that doesn't sync for 90 days has to be paired again.
- `unpair` leaves the data on the computer. Delete the directory to remove the data.

## More documentation

- [Sync your devices](https://github.com/LiamMorrow/LiftLog/blob/main/docs/DeviceSyncGuide.md): a guide to device sync
- [CLI reference](https://github.com/LiamMorrow/LiftLog/blob/main/docs/Cli.md): the data format, scripts, the MCP tools and development
- [Report a problem](https://github.com/LiamMorrow/LiftLog/issues)

## License

[AGPL-3.0-or-later](https://github.com/LiamMorrow/LiftLog/blob/main/LICENSE)
