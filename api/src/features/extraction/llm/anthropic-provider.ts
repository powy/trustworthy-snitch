import Anthropic, {
  APIConnectionError,
  APIError,
  APIUserAbortError,
  InternalServerError,
  RateLimitError,
  RequestTimeoutError,
} from '@anthropic-ai/sdk';
import type { LlmConfig } from '../../../core/config/config.js';
import {
  ProviderError,
  type Completion,
  type CompletionOptions,
  type LlmProvider,
} from './llm-provider.js';

export const ANTHROPIC_API_URL = 'https://api.anthropic.com';
export const ANTHROPIC_TIMEOUT_MS = 120_000;

// Tests only: a local server and a short timeout.
export type AnthropicProviderOptions = Readonly<{
  baseUrl?: string;
  timeoutMs?: number;
}>;

// LLM-R9: a timeout, a rate limit and a server error may pass (retried); any
// other answer of the provider is a refusal. The provider's message is never
// kept: it may echo the input (LLM-R10).
function providerErrorOf(error: unknown): unknown {
  if (error instanceof APIUserAbortError) {
    return new ProviderError('refused');
  }
  if (
    error instanceof APIConnectionError ||
    error instanceof RequestTimeoutError ||
    error instanceof RateLimitError ||
    error instanceof InternalServerError
  ) {
    return new ProviderError('unavailable');
  }
  if (error instanceof APIError) {
    return new ProviderError('refused');
  }
  return error;
}

export function createAnthropicProvider(
  config: Pick<LlmConfig, 'model' | 'apiKey'>,
  options: AnthropicProviderOptions = {},
): LlmProvider {
  // Explicit values, so that no ANTHROPIC_* variable changes where the
  // transcripts go, and the SDK neither retries (the retries are counted by
  // withProviderRetries, LLM-R9) nor logs (LLM-R10).
  const client = new Anthropic({
    apiKey: config.apiKey,
    authToken: null,
    // The SDK 1.x sends `apiKey` as a Bearer token; the Messages API takes an
    // API key in `x-api-key`, so the key goes there and Authorization is
    // omitted (null).
    defaultHeaders: { 'x-api-key': config.apiKey, Authorization: null },
    baseURL: options.baseUrl ?? ANTHROPIC_API_URL,
    maxRetries: 0,
    timeout: options.timeoutMs ?? ANTHROPIC_TIMEOUT_MS,
    logLevel: 'off',
    openTelemetry: false,
  });

  async function complete(
    prompt: string,
    { maxOutputTokens, outputSchema }: CompletionOptions,
  ): Promise<Completion> {
    try {
      const response = await client.messages.create({
        model: config.model,
        max_tokens: maxOutputTokens,
        messages: [{ role: 'user', content: prompt }],
        output_config: {
          format: { type: 'json_schema', schema: { ...outputSchema } },
        },
      });
      const text = response.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('');
      return {
        text,
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      };
    } catch (error) {
      throw providerErrorOf(error);
    }
  }

  return { complete };
}
