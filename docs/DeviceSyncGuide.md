# Sync your devices

Device sync keeps your workouts, plans and exercises synchronized between all of your devices. You can also sync with a computer, and
read and edit your data there.

Everything is end-to-end encrypted. The server can't read your workouts.

## Add a phone or tablet

1. On the new device, go to **Settings → Device sync → Set up this device**.
2. On the device that has your data, open the camera app and scan the code.
3. Follow the steps on both devices, and keep LiftLog open until the copy is done.

## Connect a computer

The computer uses a command line tool, and needs [Node](https://nodejs.org) 22.16 or later. Run this in a terminal:

```bash
npx @liftlog/cli pair
```

1. Scan the code in the terminal with the camera app on your phone, and confirm the copy.
2. The terminal asks if your phone shows the computer as connected. Check your phone, then type `y`.

If your phone uses your own device sync server, add its address: `npx @liftlog/cli pair --backend https://liftlog.example.com`.

Your feed account isn't copied to the computer. Workouts, plans and exercises are, and the copy on the computer isn't encrypted. Only pair a
computer that you trust.

## Edit your data on the computer

To edit your last workout in a text editor:

```bash
npx @liftlog/cli edit workouts --latest 1
```

After you save and close the file, the tool shows what will change and asks you to confirm. The changes are then sent to all of your devices.

To change many workouts at once, save them to a file, edit the file, and apply it:

```bash
npx @liftlog/cli sync
npx @liftlog/cli get workouts --exercise "bench press" --output bench.jsonl
npx @liftlog/cli apply bench.jsonl
```

- `undo` reverts the last change.
- Plans and exercises work the same way, such as `edit plans --active`.
- Add `--help` to any command to see its options and examples.

The [CLI reference](./Cli.md) has every command and the format of the data.

## Good to know

- The computer only syncs when you run the `sync`, `apply`, `edit` or `undo` command.
- If the tool asks for an update, run `npx @liftlog/cli@latest sync`.
- A device or computer that doesn't connect for 90 days stops syncing, and has to be paired again.
- To disconnect a computer, run `npx @liftlog/cli unpair` there. If you no longer have the computer, go to **Settings → Device sync** on your
  phone and remove it. Data that was already copied stays on the computer.
