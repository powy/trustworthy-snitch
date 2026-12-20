// Nest injection token of the model provider; its value is an LlmProvider, or
// null when the extractor is not the model.
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export type CompletionOptions = Readonly<{
  // LLM-R7: the most tokens the model may write.
  maxOutputTokens: number;
  // LLM-Q3: the JSON schema the answer must follow.
  outputSchema: Readonly<Record<string, unknown>>;
}>;

export type Completion = Readonly<{
  text: string;
  inputTokens: number;
  outputTokens: number;
}>;

export type LlmProvider = Readonly<{
  complete(prompt: string, options: CompletionOptions): Promise<Completion>;
}>;

// 'unavailable': timeout, rate limit, server error, connection error (retried).
// 'refused': any other error answered by the provider (not retried).
export type ProviderErrorKind = 'unavailable' | 'refused';

// Carries the kind only: the provider's own message may echo the input
// (rule 12 of AGENTS.md), so neither it nor a cause is kept.
export class ProviderError extends Error {
  constructor(readonly kind: ProviderErrorKind) {
    super(kind);
    this.name = 'ProviderError';
  }
}
