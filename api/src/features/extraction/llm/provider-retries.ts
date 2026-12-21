import { ProviderError } from './llm-provider.js';

// LLM-R9: at most two retries, with a growing wait.
export const PROVIDER_RETRY_DELAYS_MS: readonly number[] = [1000, 2000];

// Calls again after an 'unavailable' ProviderError while a delay is left; any
// other error, and the last 'unavailable' one, is rethrown. The wait is
// injected so that the tests do not sleep.
export async function withProviderRetries<T>(
  call: () => Promise<T>,
  options: Readonly<{
    delaysMs: readonly number[];
    wait: (ms: number) => Promise<void>;
    onRetry?: (
      retry: Readonly<{ retryNumber: number; delayMs: number }>,
    ) => void;
  }>,
): Promise<T> {
  async function attempt(retriesDone: number): Promise<T> {
    try {
      return await call();
    } catch (error) {
      const delayMs = options.delaysMs[retriesDone];
      if (
        !(error instanceof ProviderError) ||
        error.kind !== 'unavailable' ||
        delayMs === undefined
      ) {
        throw error;
      }
      options.onRetry?.({ retryNumber: retriesDone + 1, delayMs });
      await options.wait(delayMs);
      return attempt(retriesDone + 1);
    }
  }
  return attempt(0);
}
