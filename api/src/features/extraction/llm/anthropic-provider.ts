import type { LlmConfig } from '../../../core/config/config.js';
import type { LlmProvider } from './llm-provider.js';

export const ANTHROPIC_API_URL = 'https://api.anthropic.com';
export const ANTHROPIC_TIMEOUT_MS = 120_000;

// Tests only: a local server and a short timeout.
export type AnthropicProviderOptions = Readonly<{
  baseUrl?: string;
  timeoutMs?: number;
}>;

export function createAnthropicProvider(
  _config: Pick<LlmConfig, 'model' | 'apiKey'>,
  _options?: AnthropicProviderOptions,
): LlmProvider {
  throw new Error('not implemented');
}
