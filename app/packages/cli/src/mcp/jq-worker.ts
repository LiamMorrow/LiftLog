import { json } from 'jq-wasm/inline';
import { parentPort, workerData } from 'node:worker_threads';
import type { JqRequest, JqResponse } from './run-jq';

async function run({ input, program }: JqRequest): Promise<JqResponse> {
  try {
    return { type: 'finished', output: await json(input, program) };
  } catch (error) {
    return { type: 'failed', message: error instanceof Error ? error.message : String(error) };
  }
}

void run(workerData as JqRequest).then((response) => parentPort?.postMessage(response));
