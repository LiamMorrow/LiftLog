const BASE_RETRY_DELAY_MS = 2_000;
const MAX_RETRY_DELAY_MS = 5 * 60_000;

/** Runs one task at a time, in the order they were added. */
export function createTaskQueue() {
  let lastTask: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const result = lastTask.then(task, task);
    lastTask = result;
    return result;
  };
}

export function createRetry() {
  let failedAttempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    reset() {
      clearTimeout(timer);
      failedAttempts = 0;
    },
    schedule(retry: () => void) {
      clearTimeout(timer);
      timer = setTimeout(retry, Math.min(MAX_RETRY_DELAY_MS, BASE_RETRY_DELAY_MS * 2 ** failedAttempts));
      failedAttempts++;
    },
  };
}
