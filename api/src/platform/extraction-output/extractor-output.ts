import { z } from 'zod';

export type ExtractorOutputAction = Readonly<{
  type: 'action';
  text: string;
  owner: string | null;
  dueText: string | null;
  dueDate: string | null;
  sourceTurns: readonly number[];
}>;

export type ExtractorOutputDecision = Readonly<{
  type: 'decision';
  text: string;
  owner: string | null;
  sourceTurns: readonly number[];
}>;

export type ExtractorOutputItem =
  ExtractorOutputAction | ExtractorOutputDecision;

// Format version 1 of the spec EXT: the same for the replay extractor, a
// model and a recorded result file. It has no field for a status or a review
// state (EXT-R12).
export type ExtractorOutput = Readonly<{
  formatVersion: 1;
  items: readonly ExtractorOutputItem[];
}>;

export const MAX_OUTPUT_ITEMS = 500;

function notImplemented(): never {
  throw new Error('not implemented');
}

// Stub: unknown keys are stripped, the rules are in the EXT-P1 document.
export const extractorOutputSchema: z.ZodType<ExtractorOutput> =
  z.custom<ExtractorOutput>(notImplemented);

// EXT-R10: the output when it matches format version 1, null otherwise.
export function parseExtractorOutput(_value: unknown): ExtractorOutput | null {
  return notImplemented();
}

// A recorded result file: the output document plus an optional
// "simulate": { "failFirstAttempt": true } (EXT-R9, EXT-R19).
export const recordedResultFileSchema: z.ZodType<
  Readonly<{ output: ExtractorOutput; failFirstAttempt: boolean }>
> =
  z.custom<Readonly<{ output: ExtractorOutput; failFirstAttempt: boolean }>>(
    notImplemented,
  );
