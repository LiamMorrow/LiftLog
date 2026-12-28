import { Command, InvalidArgumentError } from 'commander';
import { DateTimeParseException, LocalDate } from '@js-joda/core';
import { BackendHeader, normalizeBackendUrl } from '@liftlog/models/backend';
import { debuglog } from 'node:util';
import { CliError } from './cli-error';
import { apply, ApplyOptions } from './commands/apply';
import { edit } from './commands/edit';
import { get } from './commands/get';
import { mcp } from './commands/mcp';
import { pair } from './commands/pair';
import { sync } from './commands/sync';
import { undo } from './commands/undo';
import { unpair } from './commands/unpair';
import { RecordSelection, selectExercises, selectPlans, selectWorkouts } from './select-records';

const program = new Command('liftlog')
  .description('Read and edit your LiftLog workouts, plans and exercises on this computer.')
  .helpCommand('help [command]', 'Show the help for a command')
  .configureHelp({ showGlobalOptions: false })
  .showHelpAfterError('Add --help to see how to use this command.')
  .addHelpText(
    'after',
    `
Getting started:
  $ liftlog pair                          Connect this computer to your phone
  $ liftlog get workouts --latest 5       Print your last 5 workouts
  $ liftlog edit workouts --latest 1      Edit your last workout in a text editor

Your data is in ~/.local/share/liftlog. Set LIFTLOG_HOME to use another directory.
Set NODE_DEBUG=liftlog to print the details of failed requests.`,
  );

program
  .command('pair')
  .summary('Connect this computer to a device that has your data')
  .description(
    'Connects this computer to a device that has your data. Scan the code with the camera app on that device.\n\n' +
      'Your workouts, plans and exercises are copied to this computer. Your feed account is not.',
  )
  .option('--name <name>', 'the name that your other devices show for this computer')
  .option('--backend <url>', 'the URL of your device sync backend, if you host your own', toBackendUrl)
  .option('--header <header>', 'a header for the backend, such as "X-Api-Key: secret" (can be repeated)', addHeader)
  .addHelpText(
    'after',
    `
Examples:
  $ liftlog pair
  $ liftlog pair --name "Work laptop"
  $ liftlog pair --backend https://liftlog.example.com --header "X-Api-Key: secret"`,
  )
  .action((options: { name?: string; backend?: string; header?: BackendHeader[] }) =>
    pair({ deviceName: options.name, backendUrl: options.backend, backendHeaders: options.header ?? [] }),
  );

program
  .command('sync')
  .summary('Send and receive changes')
  .description(
    'Fetches changes from your other devices, and sends changes that have not been sent yet.\n\n' +
      'Every command that reads or changes data also syncs first. Run sync on a schedule to keep this computer up to date.',
  )
  .action(sync);

const getCommand = program
  .command('get')
  .summary('Print workouts, plans or exercises as JSON')
  .description(
    'Syncs, and prints records as JSON, with one record on each line. ' +
      'Without a connection, the records come from the copy on this computer.',
  )
  .addHelpText(
    'after',
    `
Run "liftlog get <command> --help" to see the filters for each type.

Record format:
  {"type": "workout", "id": "...", "revision": "...", "value": {...}}

Examples:
  $ liftlog get workouts --exercise "pull up" --from 2026-01-01
  $ liftlog get plans --active
  $ liftlog get exercises --muscle lats --output lats.jsonl`,
  );
addRecordCommands(getCommand, 'Print', get).forEach((command) =>
  command.option('-o, --output <file>', 'save the records to a file'),
);

const editCommand = program
  .command('edit')
  .summary('Edit workouts, plans or exercises in a text editor')
  .description(
    'Opens records in your text editor. After you save and close the file, edit shows what will change and asks you to ' +
      'confirm. The changes are then saved, and sent to your other devices.',
  )
  .addHelpText(
    'after',
    `
Run "liftlog edit <command> --help" to see the filters for each type.

Set EDITOR to choose the editor, such as EDITOR="code --wait".
Set the value of a record to null to delete the record. A record that you remove from the file is not deleted.

Examples:
  $ liftlog edit workouts --latest 1
  $ liftlog edit plans --active`,
  );
addRecordCommands(editCommand, 'Edit', edit);

program
  .command('apply')
  .summary('Apply the changes in a file')
  .description(
    'Shows what the records in a file will change, and asks you to confirm. The changes are then saved, and sent to your ' +
      'other devices. Records that you did not edit are left alone.',
  )
  .argument('<file>', 'a file in the format that get prints, or - to read stdin')
  .option('--dry-run', 'only show what will change')
  .option('-y, --yes', 'apply the changes without asking')
  .addHelpText(
    'after',
    `
A record with a new id is added, and a record with the value null is deleted.
Nothing is changed if a record was changed on another device after you exported it. A record without a revision
overwrites the current value.

Examples:
  $ liftlog get workouts --exercise "pull up" --output pullups.jsonl
  $ liftlog apply pullups.jsonl
  $ liftlog apply pullups.jsonl --dry-run
  $ generate-plan | liftlog apply - --yes`,
  )
  .action((file: string, options: ApplyOptions) => apply(file, options));

program
  .command('undo')
  .summary('Revert the last apply or edit')
  .description(
    'Reverts the last apply or edit on all of your devices. Run undo again to revert the one before.\n\n' +
      'Nothing is reverted if one of the records has changed since then.',
  )
  .action(undo);

program
  .command('unpair')
  .summary('Stop syncing this computer')
  .description(
    'Sends the last changes, and stops syncing this computer with your other devices. ' +
      'Your workouts, plans and exercises stay on this computer and on your other devices.',
  )
  .option('-y, --yes', 'unpair without asking')
  .action((options: { yes?: boolean }) => unpair(options));

program
  .command('mcp')
  .summary('Let Claude and other AI apps read and edit your data')
  .description(
    'Runs an MCP server, which an AI app starts and connects to. ' +
      'The app can read your workouts, plans and exercises, and propose changes to them.',
  )
  .addHelpText(
    'after',
    `
Pair this computer first, with the pair command.

Add LiftLog to Claude Code:
  $ claude mcp add --scope user liftlog -- npx -y @liftlog/cli@latest mcp

Add LiftLog to another app, in the MCP settings of the app:
  {"mcpServers": {"liftlog": {"command": "npx", "args": ["-y", "@liftlog/cli@latest", "mcp"]}}}`,
  )
  .action(mcp);

function addRecordCommands<TOptions>(
  parent: Command,
  verb: string,
  run: (selectRecords: RecordSelection, options: TOptions) => Promise<void>,
): Command[] {
  const addRecordCommand = <TFilters>(name: string, select: (filters: TFilters) => RecordSelection) =>
    parent
      .command(name)
      .option('--id <id...>', 'only the records with these ids')
      .option('--name <text>', 'only records whose name contains this text')
      .action((options: TFilters & TOptions) => run(select(options), options));
  return [
    addRecordCommand('workouts', selectWorkouts)
      .description(`${verb} workouts, oldest first`)
      .option('--from <date>', 'only workouts on or after this date, such as 2026-01-31', toDate)
      .option('--to <date>', 'only workouts on or before this date', toDate)
      .option('--exercise <text>', 'only workouts with an exercise whose name contains this text')
      .option('--latest <count>', 'only the most recent workouts that match', toCount),
    addRecordCommand('plans', selectPlans).description(`${verb} plans`).option('--active', 'only the active plan'),
    addRecordCommand('exercises', selectExercises)
      .description(`${verb} custom exercises, and built-in exercises that you edited`)
      .option('--muscle <text>', 'only exercises for a muscle whose name contains this text'),
  ];
}

function toBackendUrl(text: string): string {
  try {
    return normalizeBackendUrl(new URL(text).href);
  } catch {
    throw new InvalidArgumentError('It has to be a URL.');
  }
}

function addHeader(text: string, headers: BackendHeader[] = []): BackendHeader[] {
  const [name, ...valueParts] = text.split(':');
  if (!name || !valueParts.length) {
    throw new InvalidArgumentError('Use the format "Name: value".');
  }
  return [...headers, { name: name.trim(), value: valueParts.join(':').trim() }];
}

function toDate(text: string): LocalDate {
  try {
    return LocalDate.parse(text);
  } catch (error) {
    throw error instanceof DateTimeParseException ? new InvalidArgumentError('Use a date such as 2026-01-31.') : error;
  }
}

function toCount(text: string): number {
  if (!/^[1-9]\d*$/.test(text)) {
    throw new InvalidArgumentError('It has to be a whole number above 0.');
  }
  return Number(text);
}

/** The API client logs failed responses with `console.debug`, which prints to stdout. */
console.debug = debuglog('liftlog');

/** A program such as `head` can stop reading early. */
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  process.exit(error.code === 'EPIPE' ? 0 : 1);
});

program.parseAsync().catch((error: unknown) => {
  console.error(error instanceof CliError ? error.message : error);
  process.exitCode = 1;
});
