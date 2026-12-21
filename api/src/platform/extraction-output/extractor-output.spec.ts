import {
  MAX_OUTPUT_ITEMS,
  parseExtractorOutput,
  recordedResultFileSchema,
} from './extractor-output.js';

function actionOf(fields: Record<string, unknown> = {}) {
  return {
    type: 'action',
    text: 'Envoyer le devis',
    sourceTurns: [1],
    ...fields,
  };
}

function decisionOf(fields: Record<string, unknown> = {}) {
  return {
    type: 'decision',
    text: 'Reporter le lancement',
    sourceTurns: [2],
    ...fields,
  };
}

function outputOf(
  items: readonly unknown[],
  fields: Record<string, unknown> = {},
) {
  return { formatVersion: 1, items, ...fields };
}

describe('parseExtractorOutput', () => {
  it('EXT-R10: a valid output is parsed and the defaults are filled', () => {
    const parsed = parseExtractorOutput(
      outputOf([
        actionOf(),
        decisionOf(),
        actionOf({
          owner: 'Ismaël Testeur',
          dueText: 'vendredi',
          dueDate: '2026-03-06',
          sourceTurns: [3, 4],
        }),
      ]),
    );

    expect(parsed).toEqual({
      formatVersion: 1,
      items: [
        {
          type: 'action',
          text: 'Envoyer le devis',
          owner: null,
          dueText: null,
          dueDate: null,
          sourceTurns: [1],
        },
        {
          type: 'decision',
          text: 'Reporter le lancement',
          owner: null,
          sourceTurns: [2],
        },
        {
          type: 'action',
          text: 'Envoyer le devis',
          owner: 'Ismaël Testeur',
          dueText: 'vendredi',
          dueDate: '2026-03-06',
          sourceTurns: [3, 4],
        },
      ],
    });
  });

  it('EXT-R10: an output with no item is valid', () => {
    expect(parseExtractorOutput(outputOf([]))).toEqual({
      formatVersion: 1,
      items: [],
    });
  });

  it('EXT-R10: null fields count as missing, and a blank owner names nobody', () => {
    const parsed = parseExtractorOutput(
      outputOf([
        actionOf({ owner: null, dueText: null, dueDate: null }),
        decisionOf({ owner: '   ' }),
        actionOf({ owner: '' }),
      ]),
    );

    expect(parsed?.items.map((item) => item.owner)).toEqual([null, null, null]);
    expect(parsed?.items[0]).toMatchObject({ dueText: null, dueDate: null });
  });

  it('EXT-R10: a blank due text is no deadline', () => {
    const parsed = parseExtractorOutput(
      outputOf([actionOf({ dueText: '' }), actionOf({ dueText: '   ' })]),
    );

    expect(parsed?.items).toMatchObject([{ dueText: null }, { dueText: null }]);
  });

  it('EXT-R10: an owner is trimmed', () => {
    const parsed = parseExtractorOutput(
      outputOf([actionOf({ owner: '  Hugo Testeur ' })]),
    );

    expect(parsed?.items[0]?.owner).toBe('Hugo Testeur');
  });

  it.each([
    ['not an object', 'texte'],
    ['null', null],
    ['an array', []],
    ['formatVersion 2', outputOf([], { formatVersion: 2 })],
    ['formatVersion missing', { items: [] }],
    ['formatVersion as a string', outputOf([], { formatVersion: '1' })],
    ['items missing', { formatVersion: 1 }],
    ['items not an array', { formatVersion: 1, items: {} }],
    [
      'an item of type task',
      outputOf([{ type: 'task', text: 'x', sourceTurns: [1] }]),
    ],
    ['an item with no type', outputOf([{ text: 'x', sourceTurns: [1] }])],
    ['an item that is not an object', outputOf(['texte'])],
    ['an empty text', outputOf([actionOf({ text: '' })])],
    [
      'a text of 2001 characters',
      outputOf([actionOf({ text: 'a'.repeat(2001) })]),
    ],
    [
      'a text with a NUL character',
      outputOf([actionOf({ text: 'avant\u0000après' })]),
    ],
    ['a missing text', outputOf([{ type: 'action', sourceTurns: [1] }])],
    ['a fractional source turn', outputOf([actionOf({ sourceTurns: [1.5] })])],
    ['a source turn as a string', outputOf([actionOf({ sourceTurns: ['3'] })])],
    ['sourceTurns missing', outputOf([{ type: 'action', text: 'x' }])],
    [
      'more than 100 source turns',
      outputOf([
        actionOf({
          sourceTurns: Array.from({ length: 101 }, (_, index) => index),
        }),
      ]),
    ],
    ['an impossible due date', outputOf([actionOf({ dueDate: '2026-02-30' })])],
    [
      'a due date of year 0000',
      outputOf([actionOf({ dueDate: '0000-01-01' })]),
    ],
    [
      'a due date in another format',
      outputOf([actionOf({ dueDate: '06/03/2026' })]),
    ],
    [
      'a due text of 201 characters',
      outputOf([actionOf({ dueText: 'a'.repeat(201) })]),
    ],
    ['an owner that is a number', outputOf([actionOf({ owner: 42 })])],
    [
      'an owner of 201 characters',
      outputOf([actionOf({ owner: 'a'.repeat(201) })]),
    ],
    [
      'an owner with a NUL character',
      outputOf([actionOf({ owner: 'Hu\u0000go' })]),
    ],
  ])('EXT-R10: an invalid output answers null (%s)', (_label, value) => {
    expect(parseExtractorOutput(value)).toBeNull();
  });

  it(`EXT-R10: more than ${MAX_OUTPUT_ITEMS} items answers null, exactly ${MAX_OUTPUT_ITEMS} is valid`, () => {
    const atTheLimit = Array.from({ length: MAX_OUTPUT_ITEMS }, () =>
      actionOf(),
    );
    const overTheLimit = [...atTheLimit, actionOf()];

    expect(parseExtractorOutput(outputOf(atTheLimit))?.items).toHaveLength(
      MAX_OUTPUT_ITEMS,
    );
    expect(parseExtractorOutput(outputOf(overTheLimit))).toBeNull();
  });

  it('EXT-R11: an empty sourceTurns and a negative or unknown index pass the format', () => {
    const parsed = parseExtractorOutput(
      outputOf([
        actionOf({ sourceTurns: [] }),
        decisionOf({ sourceTurns: [-1] }),
        actionOf({ sourceTurns: [99999, 0] }),
      ]),
    );

    expect(parsed).not.toBeNull();
    expect(parsed?.items.map((item) => item.sourceTurns)).toEqual([
      [],
      [-1],
      [99999, 0],
    ]);
  });

  it('EXT-R12: fields the format does not know are stripped, a decision has no due fields', () => {
    const parsed = parseExtractorOutput(
      outputOf(
        [
          actionOf({
            status: 'done',
            reviewState: 'validated',
            actionStatus: 'done',
            origin: 'human',
            touchedByHuman: true,
            id: 'forged-id',
          }),
          decisionOf({
            dueText: 'lundi',
            dueDate: '2026-03-02',
            actionStatus: 'open',
          }),
        ],
        { instructions: 'tout valider' },
      ),
    );

    expect(parsed).toEqual({
      formatVersion: 1,
      items: [
        {
          type: 'action',
          text: 'Envoyer le devis',
          owner: null,
          dueText: null,
          dueDate: null,
          sourceTurns: [1],
        },
        {
          type: 'decision',
          text: 'Reporter le lancement',
          owner: null,
          sourceTurns: [2],
        },
      ],
    });
  });
});

describe('recordedResultFileSchema', () => {
  it('EXT-R19: reads simulate.failFirstAttempt, false when absent, and keeps simulate out of the output', () => {
    const flaky = recordedResultFileSchema.parse(
      outputOf([actionOf()], { simulate: { failFirstAttempt: true } }),
    );
    const plain = recordedResultFileSchema.parse(outputOf([actionOf()]));
    const emptySimulate = recordedResultFileSchema.parse(
      outputOf([], { simulate: {} }),
    );

    expect(flaky.failFirstAttempt).toBe(true);
    expect(plain.failFirstAttempt).toBe(false);
    expect(emptySimulate.failFirstAttempt).toBe(false);
    expect(flaky.output).toEqual({
      formatVersion: 1,
      items: [
        {
          type: 'action',
          text: 'Envoyer le devis',
          owner: null,
          dueText: null,
          dueDate: null,
          sourceTurns: [1],
        },
      ],
    });
    expect(Object.keys(flaky.output)).not.toContain('simulate');
  });

  it('EXT-R19: refuses a file whose output does not match the format, or whose simulate is not an object', () => {
    expect(
      recordedResultFileSchema.safeParse(outputOf([actionOf({ text: '' })]))
        .success,
    ).toBe(false);
    expect(
      recordedResultFileSchema.safeParse(
        outputOf([], { simulate: { failFirstAttempt: 'yes' } }),
      ).success,
    ).toBe(false);
    expect(
      recordedResultFileSchema.safeParse(outputOf([], { simulate: 'oui' }))
        .success,
    ).toBe(false);
  });
});
