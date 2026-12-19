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
export function inputFingerprintOf(_input: FingerprintInput): string {
  throw new Error('not implemented');
}
