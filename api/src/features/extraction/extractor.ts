export const PROMPT_VERSION = 'ext-prompt-v1';

// The injection token of the extractor in use.
export const EXTRACTOR = Symbol('EXTRACTOR');

export type ExtractionInput = Readonly<{
  meetingId: string;
  attempt: number;
  meetingStartedAt: Date;
  turns: ReadonlyArray<
    Readonly<{ index: number; speaker: string; text: string }>
  >;
}>;

// The one interface the replay extractor and, later, a model implement. The
// output is untrusted: it is typed unknown until it is parsed (EXT-R10).
export type Extractor = Readonly<{
  name: 'replay' | 'llm';
  model: string | null;
  extract(input: ExtractionInput): Promise<unknown>;
}>;

export type ExtractorFailureCode = 'no_recorded_result' | 'simulated_failure';

export class ExtractorFailure extends Error {
  constructor(readonly code: ExtractorFailureCode) {
    super(code);
    this.name = 'ExtractorFailure';
  }
}
