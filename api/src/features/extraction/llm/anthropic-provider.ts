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
  type StopReason,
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
  // The status is a bare number, safe to log; a connection error has none.
  const status =
    error instanceof APIError && typeof error.status === 'number'
      ? error.status
      : null;
  if (
    error instanceof APIConnectionError ||
    error instanceof RequestTimeoutError ||
    error instanceof RateLimitError ||
    error instanceof InternalServerError
  ) {
    return new ProviderError('unavailable', status);
  }
  if (error instanceof APIError) {
    return new ProviderError('refused', status);
  }
  return error;
}

function stopReasonOf(reason: string | null): StopReason {
  switch (reason) {
    case 'end_turn':
    case 'max_tokens':
    case 'refusal':
      return reason;
    default:
      return 'other';
  }
}

export function createAnthropicProvider(
  config: Pick<LlmConfig, 'model' | 'apiKey'>,
  options: AnthropicProviderOptions = {},
): LlmProvider {
  // Explicit values, so that no ANTHROPIC_* variable changes where the
  // transcripts go, and the SDK neither retries (the retries are counted by
  // withProviderRetries, LLM-R9) nor logs (LLM-R10). ANTHROPIC_CUSTOM_HEADERS
  // is read by the SDK whatever the options: the configuration refuses it at
  // startup when EXTRACTOR=llm.
  const client = new Anthropic({
    apiKey: config.apiKey,
    authToken: null,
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
        stopReason: stopReasonOf(response.stop_reason),
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      };
    } catch (error) {
      throw providerErrorOf(error);
    }
  }

  return { complete };
}
