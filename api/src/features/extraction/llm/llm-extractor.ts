import { setTimeout as sleep } from 'node:timers/promises';
import { extractorOutputJsonSchema } from '../../../platform/extraction-output/extractor-output-json-schema.js';
import { buildExtractionPrompt } from '../extraction-prompt.js';
import {
  ExtractorFailure,
  type ExtractionInput,
  type Extractor,
  type ExtractorResult,
} from '../extractor.js';
import type { RunLogger } from '../run-extraction.js';
import { ProviderError, type LlmProvider } from './llm-provider.js';
import {
  PROVIDER_RETRY_DELAYS_MS,
  withProviderRetries,
} from './provider-retries.js';

export type LlmExtractorOptions = Readonly<{
  model: string;
  maxOutputTokens: number;
  logger: RunLogger;
  retryDelaysMs?: readonly number[];
  wait?: (ms: number) => Promise<void>;
}>;

// LLM-R4: the answer is untrusted; text that is not JSON gives null, which
// the run refuses as invalid_output.
function parseJsonOrNull(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function failureOf(error: unknown): unknown {
  if (error instanceof ProviderError) {
    return new ExtractorFailure(
      error.kind === 'unavailable' ? 'provider_unavailable' : 'provider_error',
    );
  }
  return error;
}

// LLM-R1 to R10. The log lines carry ids, durations, counts and codes only:
// never the prompt, the answer, a turn or the key (LLM-R10).
export function createLlmExtractor(
  provider: LlmProvider,
  options: LlmExtractorOptions,
): Extractor {
  const { logger } = options;
  const delaysMs = options.retryDelaysMs ?? PROVIDER_RETRY_DELAYS_MS;
  const wait = options.wait ?? ((ms: number) => sleep(ms));

  async function extract(input: ExtractionInput): Promise<ExtractorResult> {
    const prompt = buildExtractionPrompt({
      meetingStartedAt: input.meetingStartedAt,
      organizationLanguage: input.organizationLanguage,
      turns: input.turns,
    });
    const startedAt = Date.now();
    try {
      const completion = await withProviderRetries(
        () =>
          provider.complete(prompt, {
            maxOutputTokens: options.maxOutputTokens,
            outputSchema: extractorOutputJsonSchema,
          }),
        {
          delaysMs,
          wait,
          onRetry: ({ retryNumber, delayMs }) =>
            logger.log(
              `llm call for meeting ${input.meetingId} unavailable, retry ${retryNumber} in ${delayMs} ms`,
            ),
        },
      );
      logger.log(
        `llm call for meeting ${input.meetingId} answered in ${Date.now() - startedAt} ms: ${completion.inputTokens} input tokens, ${completion.outputTokens} output tokens, stop reason ${completion.stopReason}`,
      );
      return {
        output: parseJsonOrNull(completion.text),
        usage: {
          inputTokens: completion.inputTokens,
          outputTokens: completion.outputTokens,
        },
      };
    } catch (error) {
      const failure = failureOf(error);
      if (failure instanceof ExtractorFailure) {
        const statusNote =
          error instanceof ProviderError && error.status !== null
            ? ` (status ${error.status})`
            : '';
        logger.log(
          `llm call for meeting ${input.meetingId} failed: ${failure.code}${statusNote}`,
        );
      }
      throw failure;
    }
  }

  return { name: 'llm', model: options.model, extract };
}
