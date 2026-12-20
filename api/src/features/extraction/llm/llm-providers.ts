import type { LlmConfig } from '../../../core/config/config.js';
import { createAnthropicProvider } from './anthropic-provider.js';
import type { LlmProvider } from './llm-provider.js';

// One case per name of LLM_PROVIDER_NAMES.
export function createLlmProvider(config: LlmConfig): LlmProvider {
  switch (config.provider) {
    case 'anthropic':
      return createAnthropicProvider(config);
  }
}
