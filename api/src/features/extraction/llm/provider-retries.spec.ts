import { ProviderError } from './llm-provider.js';
import {
  PROVIDER_RETRY_DELAYS_MS,
  withProviderRetries,
} from './provider-retries.js';

type Step = ProviderError | Error | string;

// A call that goes through the steps in order: an error is thrown, a string
// is returned. Counts its calls.
function scriptedCall(steps: readonly Step[]) {
  let callCount = 0;
  return {
    call: async (): Promise<string> => {
      const step = steps[callCount];
      callCount += 1;
      if (step === undefined) {
        throw new Error('the script has no more steps');
      }
      if (typeof step === 'string') {
        return step;
      }
      throw step;
    },
    callCountOf: () => callCount,
  };
}

function recordedWaits() {
  const waits: number[] = [];
  return {
    wait: async (ms: number) => {
      waits.push(ms);
    },
    waits,
  };
}

describe('withProviderRetries', () => {
  it('LLM-R9: an unavailable provider is retried at most twice with a growing wait', async () => {
    const lastError = new ProviderError('unavailable');
    const { call, callCountOf } = scriptedCall([
      new ProviderError('unavailable'),
      new ProviderError('unavailable'),
      lastError,
    ]);
    const { wait, waits } = recordedWaits();

    await expect(
      withProviderRetries(call, { delaysMs: PROVIDER_RETRY_DELAYS_MS, wait }),
    ).rejects.toBe(lastError);

    expect(PROVIDER_RETRY_DELAYS_MS).toEqual([1000, 2000]);
    expect(callCountOf()).toBe(3);
    expect(waits).toEqual([1000, 2000]);
  });

  it('LLM-R9: a call that succeeds after a failure returns its result', async () => {
    const { call, callCountOf } = scriptedCall([
      new ProviderError('unavailable'),
      'the answer',
    ]);
    const { wait, waits } = recordedWaits();

    const result = await withProviderRetries(call, {
      delaysMs: PROVIDER_RETRY_DELAYS_MS,
      wait,
    });

    expect(result).toBe('the answer');
    expect(callCountOf()).toBe(2);
    expect(waits).toEqual([1000]);
  });

  it('LLM-R9: a refused call is not retried, and neither is another error', async () => {
    const refusal = new ProviderError('refused');
    const bug = new TypeError('a bug');
    for (const error of [refusal, bug]) {
      const { call, callCountOf } = scriptedCall([error, 'never reached']);
      const { wait, waits } = recordedWaits();

      await expect(
        withProviderRetries(call, { delaysMs: [1000, 2000], wait }),
      ).rejects.toBe(error);

      expect(callCountOf()).toBe(1);
      expect(waits).toEqual([]);
    }
  });

  it('LLM-R9: onRetry receives the retry number and the delay', async () => {
    const { call } = scriptedCall([
      new ProviderError('unavailable'),
      new ProviderError('unavailable'),
      'the answer',
    ]);
    const { wait } = recordedWaits();
    const retries: Array<{ retryNumber: number; delayMs: number }> = [];

    await withProviderRetries(call, {
      delaysMs: [1000, 2000],
      wait,
      onRetry: (retry) => retries.push({ ...retry }),
    });

    expect(retries).toEqual([
      { retryNumber: 1, delayMs: 1000 },
      { retryNumber: 2, delayMs: 2000 },
    ]);
  });
});
