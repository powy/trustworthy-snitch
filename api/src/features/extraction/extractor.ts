import type { OrganizationLanguage } from './extraction-prompt.js';

export const PROMPT_VERSION = 'ext-prompt-v1';

// The injection token of the extractor in use.
export const EXTRACTOR = Symbol('EXTRACTOR');

export type ExtractionInput = Readonly<{
  meetingId: string;
  attempt: number;
  meetingStartedAt: Date;
  organizationLanguage: OrganizationLanguage;
  turns: ReadonlyArray<
    Readonly<{ index: number; speaker: string; text: string }>
  >;
}>;

// LLM-R6: the tokens a model call spent.
export type TokenUsage = Readonly<{
  inputTokens: number;
  outputTokens: number;
}>;

// The output is untrusted: it is typed unknown until it is parsed (EXT-R10).
// The usage is null when no model was called.
export type ExtractorResult = Readonly<{
  output: unknown;
  usage: TokenUsage | null;
}>;

// The one interface the replay extractor and the model extractor implement.
export type Extractor = Readonly<{
  name: 'replay' | 'llm';
  model: string | null;
  extract(input: ExtractionInput): Promise<ExtractorResult>;
}>;

export type ExtractorFailureCode =
  | 'no_recorded_result'
  | 'simulated_failure'
  | 'provider_unavailable'
  | 'provider_error';

export class ExtractorFailure extends Error {
  constructor(readonly code: ExtractorFailureCode) {
    super(code);
    this.name = 'ExtractorFailure';
  }
}
