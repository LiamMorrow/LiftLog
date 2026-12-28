// @vitest-environment node
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openDatabase } from './database';

const packageDirectory = join(__dirname, '..');
const command = join(packageDirectory, 'dist/liftlog.cjs');
let directory: string;

beforeAll(async () => {
  execFileSync('node', [join(packageDirectory, '../../scripts/build-cli.mjs')]);
  directory = mkdtempSync(join(tmpdir(), 'liftlog-cli-build-'));
  (await openDatabase(join(directory, 'liftlog.db'))).close();
}, 30_000);

afterAll(() => rmSync(directory, { recursive: true }));

it('starts', () => {
  expect(execFileSync(command, ['--help'], { encoding: 'utf8' })).toContain('Usage: liftlog');
});

it('runs a jq program in the MCP server', async () => {
  const client = new Client({ name: 'spec', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command,
      args: ['mcp'],
      env: { PATH: process.env.PATH ?? '', LIFTLOG_HOME: directory },
    }),
  );

  const { content } = await client.callTool({ name: 'query', arguments: { type: 'workout', jq: 'length' } });

  expect(content[0]).toEqual({ type: 'text', text: '0' });
  await client.close();
});
