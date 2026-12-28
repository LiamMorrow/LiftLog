import { writeFileSync } from 'node:fs';
import { CliError } from '../cli-error';
import { withDatabase } from '../database';
import { countRecords } from '../describe-changes';
import type { RecordSelection } from '../select-records';

export async function get(selectRecords: RecordSelection, { output }: { output?: string }) {
  await withDatabase((db) => {
    const records = selectRecords(db);
    const lines = records.map((x) => `${JSON.stringify(x)}\n`).join('');
    if (!output) {
      process.stdout.write(lines);
      return;
    }
    try {
      writeFileSync(output, lines);
    } catch (error) {
      throw new CliError(`Could not write ${output}: ${error instanceof Error ? error.message : String(error)}`);
    }
    console.log(records.length ? `Saved ${countRecords(records)} to ${output}.` : 'Nothing matches these filters.');
  });
}
