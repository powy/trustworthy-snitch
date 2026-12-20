import type { LlmConfig } from '../../../core/config/config.js';
import type { LlmProvider } from './llm-provider.js';

// One case per name of LLM_PROVIDER_NAMES.
export function createLlmProvider(_config: LlmConfig): LlmProvider {
  throw new Error('not implemented');
}
