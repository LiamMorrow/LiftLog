import { once } from 'node:events';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { CliError } from '../cli-error';

const TimeLimitSeconds = 10;

export interface JqRequest {
  /** JSON text. */
  input: string;
  program: string;
}

export type JqResponse = { type: 'finished'; output: unknown[] } | { type: 'failed'; message: string };

/**
 * Returns every output of the program. The program can't read files or environment variables. It runs in a worker, because
 * a program that never ends can only be stopped from another thread.
 */
export async function runJq(input: object, program: string): Promise<unknown[]> {
  const workerData: JqRequest = { input: JSON.stringify(input), program };
  const worker = new Worker(join(__dirname, 'jq-worker.cjs'), { workerData });
  const timeLimit = AbortSignal.timeout(TimeLimitSeconds * 1000);
  try {
    const [response] = (await once(worker, 'message', { signal: timeLimit })) as [JqResponse];
    if (response.type === 'failed') {
      throw new CliError(response.message);
    }
    return response.output;
  } catch (error) {
    throw timeLimit.aborted
      ? new CliError(`The jq program was stopped, because it ran for more than ${TimeLimitSeconds} seconds.`)
      : error;
  } finally {
    await worker.terminate();
  }
}
