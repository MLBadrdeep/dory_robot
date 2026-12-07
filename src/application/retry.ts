export interface RetryOptions {
  readonly attempts: number;
  readonly delayMs: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly isCancelled?: () => boolean;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Runs `task` up to `attempts` times, waiting `delayMs` between failures; rethrows the last error. */
export async function retry<T>(task: () => Promise<T>, options: RetryOptions): Promise<T> {
  const sleep = options.sleep ?? defaultSleep;
  let lastError: unknown;
  for (let attempt = 1; attempt <= options.attempts; attempt += 1) {
    try {
      return await task();
    } catch (error: unknown) {
      lastError = error;
      if (attempt === options.attempts || options.isCancelled?.()) {
        break;
      }
      await sleep(options.delayMs);
    }
  }
  throw lastError;
}
