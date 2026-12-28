#!/usr/bin/env node

/** Bundles `@liftlog/cli` and the TypeScript source of the other packages into files that run on plain `node`. */

import * as esbuild from 'esbuild';
import { chmodSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '../packages/cli');

await esbuild.build({
  entryPoints: { liftlog: join(packageDir, 'src/main.ts'), 'jq-worker': join(packageDir, 'src/mcp/jq-worker.ts') },
  outdir: join(packageDir, 'dist'),
  outExtension: { '.js': '.cjs' },
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node22',
  loader: { '.sql': 'text' },
  external: ['@microsoft/signalr'],
  banner: { js: '#!/usr/bin/env -S node --disable-warning=ExperimentalWarning' },
  logLevel: 'warning',
});

chmodSync(join(packageDir, 'dist/liftlog.cjs'), 0o755);
