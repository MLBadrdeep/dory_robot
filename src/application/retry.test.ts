import { describe, expect, it } from 'vitest';
import { retry } from './retry.ts';

const noSleep = async (): Promise<void> => {};

describe('retry', () => {
  it('returns as soon as an attempt succeeds (server came up during startup)', async () => {
    let calls = 0;
    const result = await retry(
      async () => {
        calls += 1;
        if (calls < 3) {
          throw new Error('ECONNREFUSED');
        }
        return 'profile';
      },
      { attempts: 5, delayMs: 10, sleep: noSleep },
    );
    expect(result).toBe('profile');
    expect(calls).toBe(3);
  });

  it('rethrows the last error once every attempt failed', async () => {
    let calls = 0;
    await expect(
      retry(
        async () => {
          calls += 1;
          throw new Error(`fail ${calls}`);
        },
        { attempts: 3, delayMs: 10, sleep: noSleep },
      ),
    ).rejects.toThrow('fail 3');
    expect(calls).toBe(3);
  });

  it('waits delayMs between attempts, not after the last one', async () => {
    const waits: number[] = [];
    await retry(async () => Promise.reject(new Error('x')), {
      attempts: 3,
      delayMs: 400,
      sleep: async (ms) => {
        waits.push(ms);
      },
    }).catch(() => undefined);
    expect(waits).toEqual([400, 400]);
  });

  it('stops retrying when the caller cancels', async () => {
    let calls = 0;
    let cancelled = false;
    await expect(
      retry(
        async () => {
          calls += 1;
          cancelled = true;
          throw new Error('down');
        },
        { attempts: 5, delayMs: 10, sleep: noSleep, isCancelled: () => cancelled },
      ),
    ).rejects.toThrow('down');
    expect(calls).toBe(1);
  });
});
