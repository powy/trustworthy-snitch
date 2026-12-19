import { createHash } from 'node:crypto';

export type FingerprintInput = Readonly<{
  turns: ReadonlyArray<
    Readonly<{ index: number; speaker: string; text: string }>
  >;
  extractor: 'replay' | 'llm';
  model: string | null;
  promptVersion: string;
}>;

// EXT-R3: sha256 in hexadecimal of a canonical JSON of the input (the turns in
// the order given). The same input gives the same value; any change gives
// another value.
export function inputFingerprintOf(input: FingerprintInput): string {
  // The keys are listed here so their order never depends on the caller.
  const canonicalInput = {
    turns: input.turns.map((turn) => ({
      index: turn.index,
      speaker: turn.speaker,
      text: turn.text,
    })),
    extractor: input.extractor,
    model: input.model,
    promptVersion: input.promptVersion,
  };
  return createHash('sha256')
    .update(JSON.stringify(canonicalInput))
    .digest('hex');
}
