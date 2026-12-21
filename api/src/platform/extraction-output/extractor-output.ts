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

const MAX_TEXT_LENGTH = 2000;
const MAX_OWNER_LENGTH = 200;
const MAX_DUE_TEXT_LENGTH = 200;
const MAX_SOURCE_TURNS = 100;

// PostgreSQL cannot store a NUL character in a text column.
const storableText = z.string().refine((text) => !text.includes('\u0000'));

// A blank owner names nobody (EXT-R14).
const ownerSchema = storableText
  .max(MAX_OWNER_LENGTH)
  .transform((name) => name.trim())
  .transform((name) => (name === '' ? null : name))
  .nullish()
  .transform((name) => name ?? null);

// A blank deadline is no deadline (EXT-D14).
const dueTextSchema = storableText
  .max(MAX_DUE_TEXT_LENGTH)
  .transform((text) => (text.trim() === '' ? null : text))
  .nullish()
  .transform((text) => text ?? null);

// The date pattern accepts year 0000, which a PostgreSQL date refuses: the
// run would fail on the insert with internal_error, not invalid_output.
const EARLIEST_STORABLE_DATE = '0001-01-01';

const dueDateSchema = z.iso
  .date()
  .refine((date) => date >= EARLIEST_STORABLE_DATE)
  .nullish()
  .transform((date) => date ?? null);

// An empty, negative or unknown index is dropped later with its item
// (EXT-R11), it is not a format error.
const sourceTurnsSchema = z.array(z.int()).max(MAX_SOURCE_TURNS);

const itemTextSchema = storableText.min(1).max(MAX_TEXT_LENGTH);

// Unknown keys are stripped: there is no field for a status or a review
// state, so a transcript cannot set one (EXT-R12, EXT-D9).
const actionSchema = z.object({
  type: z.literal('action'),
  text: itemTextSchema,
  owner: ownerSchema,
  dueText: dueTextSchema,
  dueDate: dueDateSchema,
  sourceTurns: sourceTurnsSchema,
});

const decisionSchema = z.object({
  type: z.literal('decision'),
  text: itemTextSchema,
  owner: ownerSchema,
  sourceTurns: sourceTurnsSchema,
});

const outputFields = {
  formatVersion: z.literal(1),
  items: z
    .array(z.discriminatedUnion('type', [actionSchema, decisionSchema]))
    .max(MAX_OUTPUT_ITEMS),
};

export const extractorOutputSchema: z.ZodType<ExtractorOutput> =
  z.object(outputFields);

// EXT-R10: the output when it matches format version 1, null otherwise.
export function parseExtractorOutput(value: unknown): ExtractorOutput | null {
  const parsed = extractorOutputSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// A recorded result file: the output document plus an optional
// "simulate": { "failFirstAttempt": true } (EXT-R9, EXT-R19).
export const recordedResultFileSchema: z.ZodType<
  Readonly<{ output: ExtractorOutput; failFirstAttempt: boolean }>
> = z
  .object({
    ...outputFields,
    simulate: z.object({ failFirstAttempt: z.boolean().optional() }).optional(),
  })
  .transform(({ formatVersion, items, simulate }) => ({
    output: { formatVersion, items },
    failFirstAttempt: simulate?.failFirstAttempt ?? false,
  }));
