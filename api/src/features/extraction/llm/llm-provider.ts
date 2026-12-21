// Nest injection token of the model provider; its value is an LlmProvider, or
// null when the extractor is not the model.
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export type CompletionOptions = Readonly<{
  // LLM-R7: the most tokens the model may write.
  maxOutputTokens: number;
  // LLM-Q3: the JSON schema the answer must follow.
  outputSchema: Readonly<Record<string, unknown>>;
}>;

// Why the model stopped writing. 'max_tokens': the answer is cut at the limit.
export type StopReason = 'end_turn' | 'max_tokens' | 'refusal' | 'other';

export type Completion = Readonly<{
  text: string;
  stopReason: StopReason;
  inputTokens: number;
  outputTokens: number;
}>;

export type LlmProvider = Readonly<{
  complete(prompt: string, options: CompletionOptions): Promise<Completion>;
}>;

// 'unavailable': timeout, rate limit, server error, connection error (retried).
// 'refused': any other error answered by the provider (not retried).
export type ProviderErrorKind = 'unavailable' | 'refused';

// Carries the kind and the HTTP status only (null when the provider answered
// none): the provider's own message may echo the input (rule 12 of AGENTS.md),
// so neither it nor a cause is kept.
export class ProviderError extends Error {
  constructor(
    readonly kind: ProviderErrorKind,
    readonly status: number | null = null,
  ) {
    super(kind);
    this.name = 'ProviderError';
  }
}
