import type { Extractor } from '../extractor.js';
import type { RunLogger } from '../run-extraction.js';
import type { LlmProvider } from './llm-provider.js';

export type LlmExtractorOptions = Readonly<{
  model: string;
  maxOutputTokens: number;
  logger: RunLogger;
  retryDelaysMs?: readonly number[];
  wait?: (ms: number) => Promise<void>;
}>;

export function createLlmExtractor(
  _provider: LlmProvider,
  options: LlmExtractorOptions,
): Extractor {
  return {
    name: 'llm',
    model: options.model,
    extract: () => Promise.reject(new Error('not implemented')),
  };
}
