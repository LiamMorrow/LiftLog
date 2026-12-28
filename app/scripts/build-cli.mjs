#!/usr/bin/env node

/** Bundles `@liftlog/cli` and the TypeScript source of the other packages into one file that runs on plain `node`. */

import * as esbuild from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '../packages/cli');

await esbuild.build({
  entryPoints: [join(packageDir, 'src/main.ts')],
  outfile: join(packageDir, 'dist/liftlog.cjs'),
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node22',
  loader: { '.sql': 'text' },
  external: ['@microsoft/signalr'],
  banner: { js: '#!/usr/bin/env -S node --disable-warning=ExperimentalWarning' },
  logLevel: 'warning',
});
