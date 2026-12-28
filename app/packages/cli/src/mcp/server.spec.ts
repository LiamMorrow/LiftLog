// @vitest-environment node
import { LocalDate } from '@js-joda/core';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivePlanId, TestDevices } from '../__test__/test-devices';
import { createMcpServer } from './server';

/** Runs the TypeScript source of the worker, because only a build has `jq-worker.cjs`. */
vi.mock('node:worker_threads', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:worker_threads')>();
  class SourceWorker extends original.Worker {
    constructor(path: string, options: import('node:worker_threads').WorkerOptions) {
      super(path.replace('jq-worker.cjs', 'jq-worker.ts'), {
        ...options,
        execArgv: ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON'],
      });
    }
  }
  return { ...original, Worker: SourceWorker };
});

const RenameExercise =
  '.[] | (.value.recordedExercises[].blueprint | select(.name == "Pull ups") | .name) = "Pull-ups"';

let devices: TestDevices;
let clients: Client[];

beforeEach(async () => {
  devices = await TestDevices.create();
  clients = [];
});

afterEach(async () => {
  await Promise.all(clients.map((x) => x.close()));
  devices.delete();
  vi.restoreAllMocks();
});

describe.each([['2025-11-25'], ['2026-07-28']])('in an app that uses MCP %s', (protocolVersion) => {
  it('applies and undoes changes that the user accepts', async () => {
    const app = await connect({ protocolVersion, answer: 'accept' });
    const proposal = await app.call('propose_changes', { type: 'workout', jq: RenameExercise });
    expect(proposal).toContain('recordedExercises[].blueprint.name: "Pull ups" -> "Pull-ups" (3 workouts)');
    expect(await readExerciseNameOnPhone()).toBe('Pull ups');

    expect(await app.call('apply_changes', { proposalId: getProposalId(proposal) })).toContain('Changed 3 workouts.');
    expect(app.questions).toEqual([
      expect.stringMatching(/^Apply changes to 3 workouts on all of your devices\?[^]*"Pull ups" -> "Pull-ups"/),
    ]);
    expect(await readExerciseNameOnPhone()).toBe('Pull-ups');

    expect(await app.call('undo')).toBe('Reverted 3 workouts.');
    expect(app.questions).toHaveLength(2);
    expect(await readExerciseNameOnPhone()).toBe('Pull ups');
  });

  it.each(['decline', 'cancel'] as const)('changes nothing if the user answers with %s', async (answer) => {
    const app = await connect({ protocolVersion, answer });
    const proposal = await app.call('propose_changes', { type: 'workout', jq: RenameExercise });

    expect(await app.call('apply_changes', { proposalId: getProposalId(proposal) })).toBe(
      'The user did not accept. Nothing was changed.',
    );
    expect(await readExerciseNameOnPhone()).toBe('Pull ups');
  });
});

describe('query', () => {
  it('gets the changes that are waiting on the server', async () => {
    const app = await connect();
    await devices.changeWorkoutOnPhone('workout-1', (x) => x.with({ date: LocalDate.of(2025, 5, 5) }));

    expect(await app.call('query', { type: 'workout', jq: '.[] | [.id, .value.date]' })).toBe(
      ['["workout-1","2025-05-05"]', '["workout-2","2026-01-02"]', '["workout-3","2026-01-03"]'].join('\n'),
    );
    expect(devices.waitingMessageCount).toBe(0);
  });

  it('uses the copy on this computer if the server is not reachable', async () => {
    const app = await connect();
    devices.server.isReachable = false;

    const result = await app.call('query', { type: 'plan', jq: '.[] | {id, active, name: .value.name}' });

    expect(result).toContain(`{"id":"${ActivePlanId}","active":true,"name":"My plan"}`);
    expect(result).toContain('The data may be out of date.');
  });

  it('has no access to environment variables', async () => {
    vi.stubEnv('LIFTLOG_SPEC_SECRET', 'secret');
    const app = await connect();

    expect(await app.call('query', { type: 'plan', jq: '$ENV.LIFTLOG_SPEC_SECRET' })).toBe('null');
  });

  it.each([
    ['is not valid', '.[', 'syntax error'],
    ['returns too much', '"x" * 50000', 'the limit is 40000'],
  ])('returns an error if the program %s', async (_, jq, message) => {
    const app = await connect();

    expect(await app.call('query', { type: 'workout', jq })).toMatch(new RegExp(`^Error: [^]*${message}`));
  });

  it('stops a program that never ends', async () => {
    const createTimeLimit = AbortSignal.timeout.bind(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => createTimeLimit(300));
    const app = await connect();

    expect(await app.call('query', { type: 'plan', jq: 'def f: f; f' })).toBe(
      'Error: The jq program was stopped, because it ran for more than 10 seconds.',
    );
    expect(timeout).toHaveBeenCalledWith(10_000);
  });
});

describe('propose_changes', () => {
  it('adds a record with a new id, in an app that cannot ask the user', async () => {
    const app = await connect();
    const plan = JSON.parse(await app.call('query', { type: 'plan', jq: '.[0].value' })) as object;

    const proposal = await app.call('propose_changes', {
      type: 'plan',
      records: [{ value: { ...plan, name: 'New' } }],
    });
    expect(proposal).toContain('only call apply_changes after they agree');
    await app.call('apply_changes', { proposalId: getProposalId(proposal) });

    expect(await devices.readPlanNamesOnPhone()).toEqual(expect.arrayContaining(['My plan', 'New']));
  });

  it.each([
    ['both jq and records', { type: 'plan', jq: '.', records: [] }, 'Use either "jq" or "records".'],
    ['a value that the app does not allow', { type: 'workout', jq: '.[0] | .value.mood = 1' }, 'unknown fields: mood'],
    ['a deleted active plan', { type: 'plan', jq: '.[0] | .value = null' }, 'the active plan cannot be deleted'],
  ])('refuses %s', async (_, input, message) => {
    const app = await connect();

    const result = await app.call('propose_changes', input);

    expect(result).toMatch(/^Error: /);
    expect(result).toContain(message);
  });
});

it('refuses a proposal if the record changed on the phone since then', async () => {
  const app = await connect({ answer: 'accept' });
  const proposal = await app.call('propose_changes', { type: 'workout', jq: RenameExercise });
  await devices.changeWorkoutOnPhone('workout-1', (x) => x.with({ date: LocalDate.of(2025, 5, 5) }));

  expect(await app.call('apply_changes', { proposalId: getProposalId(proposal) })).toContain(
    'workout workout-1: changed on one of your devices',
  );
  expect(await readExerciseNameOnPhone()).toBe('Pull ups');
});

interface AppOptions {
  protocolVersion?: string;
  /** Without an answer, the app can't ask the user. */
  answer?: 'accept' | 'decline' | 'cancel';
}

async function connect({ protocolVersion = '2025-11-25', answer }: AppOptions = {}) {
  const questions: string[] = [];
  const client = new Client(
    { name: 'spec', version: '1.0.0' },
    {
      capabilities: answer ? { elicitation: { form: {} } } : {},
      versionNegotiation: { mode: protocolVersion === '2025-11-25' ? 'legacy' : { pin: protocolVersion } },
    },
  );
  if (answer) {
    client.setRequestHandler('elicitation/create', ({ params }) => {
      questions.push(params.message);
      return answer === 'accept' ? { action: answer, content: {} } : { action: answer };
    });
  }
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  serveStdio(createMcpServer, { transport: serverTransport });
  await client.connect(clientTransport);
  clients.push(client);
  return {
    questions,
    /** Returns the text of the result. The text of an error starts with "Error: ". */
    async call(name: string, input: Record<string, unknown> = {}): Promise<string> {
      const { content, isError } = await client.callTool({ name, arguments: input });
      const text = content.map((x) => (x.type === 'text' ? x.text : x.type)).join('\n');
      return isError ? `Error: ${text}` : text;
    },
  };
}

function getProposalId(proposal: string): string {
  return /^Proposal (\S+)/.exec(proposal)?.[1] ?? '';
}

async function readExerciseNameOnPhone() {
  return (await devices.readWorkoutOnPhone('workout-2'))?.recordedExercises[0]?.blueprint.name;
}
