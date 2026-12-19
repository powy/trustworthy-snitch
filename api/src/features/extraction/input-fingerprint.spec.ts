import {
  inputFingerprintOf,
  type FingerprintInput,
} from './input-fingerprint.js';

const baseInput: FingerprintInput = {
  turns: [
    { index: 0, speaker: 'Hugo Testeur', text: 'Bonjour à tous.' },
    { index: 1, speaker: 'Speaker 1', text: 'Commençons.' },
  ],
  extractor: 'replay',
  model: null,
  promptVersion: 'prompt-test-v1',
};

describe('inputFingerprintOf', () => {
  it('EXT-R3: equal inputs give the same fingerprint, a sha256 in hexadecimal', () => {
    const copy: FingerprintInput = {
      ...baseInput,
      turns: baseInput.turns.map((turn) => ({ ...turn })),
    };

    expect(inputFingerprintOf(copy)).toBe(inputFingerprintOf(baseInput));
    expect(inputFingerprintOf(baseInput)).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    [
      'a turn text',
      {
        ...baseInput,
        turns: [
          baseInput.turns[0],
          { index: 1, speaker: 'Speaker 1', text: 'Commençons vite.' },
        ],
      },
    ],
    [
      'a speaker',
      {
        ...baseInput,
        turns: [
          baseInput.turns[0],
          { index: 1, speaker: 'Speaker 2', text: 'Commençons.' },
        ],
      },
    ],
    [
      'the order of the turns',
      { ...baseInput, turns: [...baseInput.turns].reverse() },
    ],
    ['a missing turn', { ...baseInput, turns: baseInput.turns.slice(0, 1) }],
    ['the extractor', { ...baseInput, extractor: 'llm' }],
    ['the model', { ...baseInput, model: 'modele-test' }],
    ['the prompt version', { ...baseInput, promptVersion: 'prompt-test-v2' }],
  ] satisfies ReadonlyArray<readonly [string, FingerprintInput]>)(
    'EXT-R3: the fingerprint changes with %s',
    (_label, changed) => {
      expect(inputFingerprintOf(changed)).not.toBe(
        inputFingerprintOf(baseInput),
      );
    },
  );
});
