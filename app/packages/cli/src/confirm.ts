import { createInterface } from 'node:readline/promises';

/** Returns false if the user presses Ctrl+C or Ctrl+D. */
export async function confirm(question: string): Promise<boolean> {
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  const closed = new AbortController();
  readline.on('close', () => closed.abort());
  try {
    const answer = await readline.question(`${question} [y/N] `, { signal: closed.signal });
    return /^y(es)?$/i.test(answer.trim());
  } catch (error) {
    if (closed.signal.aborted) {
      console.log();
      return false;
    }
    throw error;
  } finally {
    readline.close();
  }
}
