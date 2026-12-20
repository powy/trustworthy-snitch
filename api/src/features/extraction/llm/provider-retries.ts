export const PROVIDER_RETRY_DELAYS_MS: readonly number[] = [1000, 2000];

export async function withProviderRetries<T>(
  _call: () => Promise<T>,
  _options: Readonly<{
    delaysMs: readonly number[];
    wait: (ms: number) => Promise<void>;
    onRetry?: (
      retry: Readonly<{ retryNumber: number; delayMs: number }>,
    ) => void;
  }>,
): Promise<T> {
  throw new Error('not implemented');
}
