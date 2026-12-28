import type { Database } from '@liftlog/database/database';
import { readActiveProgramId } from '@liftlog/database/programs';
import { createTaskQueue } from '@liftlog/sync/device-sync/task-queue';
import { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { randomUUID } from 'node:crypto';
import * as z from 'zod/v4';
import packageJson from '../../package.json';
import { CliError } from '../cli-error';
import { undoChanges } from '../commands/undo';
import { countRecords, describeChanges } from '../describe-changes';
import { readRecordChanges } from '../exported-record';
import { isJsonObject, JsonValue } from '../json';
import {
  applyChanges,
  readLastAppliedChanges,
  RecordChange,
  toUndoChanges,
  writeAppliedChanges,
} from '../record-changes';
import { RecordTypeName, recordTypes } from '../record-types';
import { selectExercises, selectPlans, selectWorkouts } from '../select-records';
import { sendChanges, withLatestData, withSyncedDevice } from '../synced-device';
import { askUser, canAskUser } from './ask-user';
import { runJq } from './run-jq';

const MaxResultLength = 40_000;
const MaxDescribedLines = 100;
const MaxLinesToConfirm = 30;

const Instructions = `LiftLog is a workout tracker. This server reads and edits a copy of the user's data on this computer, which syncs with their phone.

- Read and edit data with jq programs. Call get_schema before you write a program that depends on the fields.
- The whole history is large. Select or count what you need in the program.
- To edit data, call propose_changes, show the user what will change, and then call apply_changes.
- If the computer is not paired, ask the user to run "npx @liftlog/cli pair" in a terminal.`;

const typeSchema = z.enum(['workout', 'plan', 'exercise']);

const jqInputDescription =
  'The input is an array of records, such as [{"id": "...", "revision": "...", "value": {...}}]. Workouts are sorted from ' +
  'oldest to newest. Plans also have "active". A workout that is in progress is left out. Exercises are only the custom ' +
  'exercises, and the built-in exercises that the user edited.';

const recordSchema = z.object({
  id: z.string().min(1).optional().describe('Leave out the id to add a new record'),
  revision: z
    .string()
    .optional()
    .describe('The revision from query, if you are changing a record that you read earlier'),
  value: z.record(z.string(), z.unknown()).nullable().describe('The complete new value, or null to delete the record'),
});

type RecordInput = z.infer<typeof recordSchema>;

export function createMcpServer(): McpServer {
  const server = new McpServer({ name: 'liftlog', version: packageJson.version }, { instructions: Instructions });
  const enqueueTask = createTaskQueue();
  const proposals = new Map<string, RecordChange[]>();

  server.registerTool(
    'get_schema',
    {
      title: 'Get the format of the data',
      description: 'Returns the JSON schema for the value of a workout, plan or exercise.',
      inputSchema: z.object({ type: typeSchema }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ type }) => toResult(JSON.stringify(recordTypes[type].schema)),
  );

  server.registerTool(
    'query',
    {
      title: 'Read workouts, plans or exercises',
      description: `Runs a jq program on the user's data and returns the output. ${jqInputDescription}

Count how often each exercise name was used:
[.[].value.recordedExercises[].blueprint.name] | group_by(.) | map({name: .[0], count: length})

Get the last 3 workouts:
.[-3:]`,
      inputSchema: z.object({ type: typeSchema, jq: z.string().describe('A jq 1.8 program') }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ type, jq }) =>
      enqueueTask(async () => {
        const warnings: string[] = [];
        const records = await withLatestData(
          (x) => warnings.push(x),
          (db) => readRecords(db, type),
        );
        const output = await runJq(records, jq);
        const text = output.map((x) => JSON.stringify(x)).join('\n');
        if (text.length > MaxResultLength) {
          throw new CliError(
            `The output has ${text.length} characters, and the limit is ${MaxResultLength}. Select fewer records or fields.`,
          );
        }
        return toResult(text || 'The program had no output.', ...warnings);
      }),
  );

  server.registerTool(
    'propose_changes',
    {
      title: 'Preview changes',
      description: `Checks changes to records, and returns a description of what will change. Nothing is saved until you call apply_changes with the proposal id.

Use either "jq" or "records":
- "jq" is for changing many records. ${jqInputDescription} The program returns the records to change, each with its complete new value. Records that it leaves out stay the same. The "active" field can't be changed.
- "records" is for adding records, or for replacing a few of them.

A value of null deletes the record.

Rename an exercise in every workout:
.[] | (.value.recordedExercises[].blueprint | select(.name == "Pull ups") | .name) = "Pull-ups"`,
      inputSchema: z.object({
        type: typeSchema,
        jq: z.string().optional().describe('A jq 1.8 program that returns the changed records'),
        records: z.array(recordSchema).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ type, jq, records }, context) =>
      enqueueTask(async () => {
        if ((jq === undefined) === (records === undefined)) {
          throw new CliError('Use either "jq" or "records".');
        }
        const warnings: string[] = [];
        const changes = await withLatestData(
          (x) => warnings.push(x),
          async (db) => {
            const changedRecords =
              jq === undefined
                ? (records ?? []).map((x) => withId(type, x))
                : (await runJq(readRecords(db, type), jq)).flat();
            return readChanges(db, type, changedRecords);
          },
        );
        if (!changes.length) {
          return toResult('These records are the same as the current ones. There is nothing to change.', ...warnings);
        }
        const proposalId = randomUUID().slice(0, 8);
        proposals.set(proposalId, changes);
        const nextStep = canAskUser(server, context)
          ? 'Show the user what will change. apply_changes also asks the user to confirm.'
          : 'Show the user what will change, and only call apply_changes after they agree.';
        return toResult(
          `Proposal ${proposalId} changes ${countRecords(changes)}:\n${describe(changes, MaxDescribedLines)}\n\n${nextStep}`,
          ...warnings,
        );
      }),
  );

  server.registerTool(
    'apply_changes',
    {
      title: 'Apply changes on all devices',
      description:
        "Saves a proposal from propose_changes, and sends the changes to all of the user's devices. Nothing is saved if a " +
        'record has changed since the proposal. Make a new proposal in that case.',
      inputSchema: z.object({ proposalId: z.string() }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    ({ proposalId }, context) =>
      enqueueTask(async () => {
        const changes = proposals.get(proposalId);
        if (!changes) {
          throw new CliError(`There is no proposal "${proposalId}". Call propose_changes first.`);
        }
        const question = `Apply changes to ${countRecords(changes)} on all of your devices?`;
        const answer = askUser(server, context, `${question}\n\n${describe(changes, MaxLinesToConfirm)}`);
        if (answer) {
          return answer;
        }
        const result = await withSyncedDevice(async (device, db) => {
          applyChanges(db, changes, writeAppliedChanges);
          proposals.delete(proposalId);
          return sendChanges(device, `Changed ${countRecords(changes)}. The undo tool can revert this.`);
        });
        return toResult(result);
      }),
  );

  server.registerTool(
    'undo',
    {
      title: 'Undo the last change on all devices',
      description:
        "Reverts the last change that was applied from this computer, on all of the user's devices. Call it again to revert " +
        'the change before. Nothing is reverted if a record has changed since then.',
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    (context) =>
      enqueueTask(async () => {
        const lastApplied = readLastAppliedChanges();
        if (!lastApplied) {
          throw new CliError('There is nothing to undo.');
        }
        const changes = toUndoChanges(lastApplied.changes);
        const question = `Undo the last change to ${countRecords(changes)} on all of your devices?`;
        const answer = askUser(server, context, `${question}\n\n${describe(changes, MaxLinesToConfirm)}`);
        return answer ?? toResult(await undoChanges(lastApplied));
      }),
  );

  return server;
}

function readRecords(db: Database, type: RecordTypeName): object[] {
  const toQueriedRecord = ({ id, revision, value }: { id: string; revision?: string; value: JsonValue }) => ({
    id,
    revision,
    value,
  });
  if (type === 'plan') {
    const activePlanId = readActiveProgramId(db);
    return selectPlans({})(db).map((x) => ({ ...toQueriedRecord(x), active: x.id === activePlanId }));
  }
  const selectRecords = type === 'workout' ? selectWorkouts({}) : selectExercises({});
  return selectRecords(db).map(toQueriedRecord);
}

function readChanges(db: Database, type: RecordTypeName, records: unknown[]): RecordChange[] {
  return readRecordChanges(db, JSON.stringify(records.map((x) => (isJsonObject(x) ? { ...x, type } : x))));
}

function withId(type: RecordTypeName, record: RecordInput): RecordInput {
  if (record.id) {
    return record;
  }
  const id = randomUUID();
  const { value } = record;
  return { id, value: value && type === 'workout' ? { ...value, id } : value };
}

function describe(changes: RecordChange[], maxLines: number): string {
  const lines = describeChanges(changes).split('\n');
  const hiddenCount = lines.length - maxLines;
  return [...lines.slice(0, maxLines), ...(hiddenCount > 0 ? [`and ${hiddenCount} more changes`] : [])].join('\n');
}

function toResult(...texts: string[]): CallToolResult {
  return { content: texts.map((text) => ({ type: 'text', text })) };
}
