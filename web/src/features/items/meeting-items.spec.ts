import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '@/messages/fr';
import { formatTurnTime } from '../../lib/format-turn-time.ts';
import {
  NEW_ITEM_NO_OWNER_CHOICE,
  actionStatusLabelOf,
  canValidate,
  dueLabelOf,
  itemEditPlanOf,
  itemMarksOf,
  newItemPlanOf,
  originLabelOf,
  ownerChoiceValueOf,
  ownerChoicesOf,
  ownerRequestOf,
  reviewStateLabelOf,
  sourceTurnsOf,
  splitItemsByType,
  visibleItemsOf,
} from './meeting-items.ts';

describe('splitItemsByType', () => {
  it('EXT-R26: actions and decisions are apart, each in the order received', () => {
    const items = [
      { type: 'decision' as const, text: 'd1' },
      { type: 'action' as const, text: 'a1' },
      { type: 'action' as const, text: 'a2' },
      { type: 'decision' as const, text: 'd2' },
      { type: 'action' as const, text: 'a3' },
    ];
    const snapshot = structuredClone(items);

    const { actions, decisions } = splitItemsByType(items);

    expect(actions.map((item) => item.text)).toEqual(['a1', 'a2', 'a3']);
    expect(decisions.map((item) => item.text)).toEqual(['d1', 'd2']);
    expect(items).toEqual(snapshot);
    expect(splitItemsByType([])).toEqual({ actions: [], decisions: [] });
  });
});

describe('dueLabelOf', () => {
  it('EXT-R26: the due label of an action is a French long date, the due text, or "no due date"', () => {
    expect(dueLabelOf({ dueDate: '2026-03-06', dueText: null })).toBe(
      '6 mars 2026',
    );
    expect(dueLabelOf({ dueDate: '2026-01-01', dueText: null })).toBe(
      '1 janvier 2026',
    );
    expect(
      dueLabelOf({ dueDate: '2026-03-06', dueText: 'd’ici vendredi' }),
    ).toBe('6 mars 2026 (d’ici vendredi)');
    expect(dueLabelOf({ dueDate: null, dueText: 'd’ici vendredi' })).toBe(
      'd’ici vendredi',
    );
    expect(dueLabelOf({ dueDate: null, dueText: null })).toBe(
      messages.items.noDueDate,
    );
  });

  describe('in a zone west of UTC', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.resetModules();
    });

    it('EXT-R26: the due date does not shift to the day before', async () => {
      // The formatter is created when the module loads: pin the zone first.
      vi.stubEnv('TZ', 'America/Los_Angeles');
      vi.resetModules();
      const { dueLabelOf: dueLabelInWestZone } =
        await import('./meeting-items.ts');

      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(
        'America/Los_Angeles',
      );
      expect(dueLabelInWestZone({ dueDate: '2026-01-01', dueText: null })).toBe(
        '1 janvier 2026',
      );
      expect(dueLabelInWestZone({ dueDate: '2026-03-06', dueText: null })).toBe(
        '6 mars 2026',
      );
    });
  });
});

describe('sourceTurnsOf', () => {
  const turns = [
    { index: 0, speaker: 'Hugo Testeur', startSeconds: 0 },
    { index: 1, speaker: 'Ismaël Testeur', startSeconds: 65.9 },
    { index: 2, speaker: 'Speaker 1', startSeconds: 3723 },
  ];

  it("ITEM-R14: the source turns of an item are labelled by speaker and time, in the item's order, unknown indexes left out", () => {
    const item = { sourceTurns: [2, 99, 0, 1] };
    const itemBefore = structuredClone(item);
    const turnsBefore = structuredClone(turns);

    expect(sourceTurnsOf(item, turns)).toEqual([
      {
        index: 2,
        label: messages.items.sourceTurn('Speaker 1', formatTurnTime(3723)),
      },
      {
        index: 0,
        label: messages.items.sourceTurn('Hugo Testeur', formatTurnTime(0)),
      },
      {
        index: 1,
        label: messages.items.sourceTurn(
          'Ismaël Testeur',
          formatTurnTime(65.9),
        ),
      },
    ]);
    expect(sourceTurnsOf({ sourceTurns: [] }, turns)).toEqual([]);
    expect(sourceTurnsOf({ sourceTurns: [5] }, turns)).toEqual([]);
    expect(sourceTurnsOf({ sourceTurns: [0] }, [])).toEqual([]);
    expect(item).toEqual(itemBefore);
    expect(turns).toEqual(turnsBefore);
  });
});

describe('itemMarksOf and originLabelOf', () => {
  const reviewStateMarks = {
    proposed: messages.items.toValidate,
    validated: messages.items.validated,
    rejected: messages.items.rejected,
  } as const;

  it('ITEM-R15, ITEM-R16, ITEM-R17: the marks of an item follow its review state and its two flags; the origin label follows its origin', () => {
    for (const reviewState of ['proposed', 'validated', 'rejected'] as const) {
      for (const ownerIsDefault of [false, true]) {
        for (const newerExtraction of [false, true]) {
          const item = { reviewState, ownerIsDefault, newerExtraction };
          const itemBefore = { ...item };

          expect(itemMarksOf(item), JSON.stringify(item)).toEqual([
            reviewStateMarks[reviewState],
            ...(ownerIsDefault ? [messages.items.defaultOwner] : []),
            ...(newerExtraction ? [messages.items.newerExtraction] : []),
          ]);
          expect(item).toEqual(itemBefore);
        }
      }
    }
    expect(
      (['proposed', 'validated', 'rejected'] as const).map(reviewStateLabelOf),
    ).toEqual([
      messages.items.toValidate,
      messages.items.validated,
      messages.items.rejected,
    ]);
    expect(originLabelOf({ origin: 'machine' })).toBe(
      messages.items.origin.machine,
    );
    expect(originLabelOf({ origin: 'human' })).toBe(
      messages.items.origin.human,
    );
  });
});

describe('canValidate', () => {
  it('ITEM-R7, ITEM-R17: validating is offered until the item is validated, and again while a newer extraction is marked', () => {
    const cases = [
      { reviewState: 'proposed', newerExtraction: false, expected: true },
      { reviewState: 'rejected', newerExtraction: false, expected: true },
      { reviewState: 'validated', newerExtraction: false, expected: false },
      { reviewState: 'validated', newerExtraction: true, expected: true },
      { reviewState: 'proposed', newerExtraction: true, expected: true },
    ] as const;

    for (const { expected, ...item } of cases) {
      expect(canValidate(item), JSON.stringify(item)).toBe(expected);
    }
  });
});

describe('visibleItemsOf', () => {
  it('ITEM-R19: rejected items are hidden unless asked', () => {
    const items = [
      { id: 'a', reviewState: 'proposed' as const },
      { id: 'b', reviewState: 'rejected' as const },
      { id: 'c', reviewState: 'validated' as const },
      { id: 'd', reviewState: 'rejected' as const },
    ];
    const itemsBefore = structuredClone(items);

    expect(visibleItemsOf(items, false).map(({ id }) => id)).toEqual([
      'a',
      'c',
    ]);
    expect(visibleItemsOf(items, true).map(({ id }) => id)).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(visibleItemsOf([], false)).toEqual([]);
    expect(items).toEqual(itemsBefore);
  });
});

describe('the owner of an item', () => {
  it('ITEM-R18: the owner choices, the choice of an owner and the request it makes', () => {
    expect(
      ownerChoicesOf(
        [
          { id: 'u1', name: 'Hugo Testeur' },
          { id: 'u2', name: 'Ismaël Testeur' },
        ],
        [{ id: 'e1', name: 'Zoé Externe' }],
      ),
    ).toEqual({
      colleagues: [
        { value: 'user:u1', label: 'Hugo Testeur' },
        { value: 'user:u2', label: 'Ismaël Testeur' },
      ],
      externalParticipants: [{ value: 'external:e1', label: 'Zoé Externe' }],
    });
    expect(ownerChoicesOf([], [])).toEqual({
      colleagues: [],
      externalParticipants: [],
    });

    expect(ownerRequestOf('user:u1', '')).toEqual({ userId: 'u1' });
    expect(ownerRequestOf('external:e1', 'ignoré')).toEqual({
      externalParticipantId: 'e1',
    });
    expect(ownerRequestOf('other', '  Gaëtan Invité  ')).toEqual({
      name: 'Gaëtan Invité',
    });
    expect(ownerRequestOf('other', '')).toBeNull();
    expect(ownerRequestOf('other', '   ')).toBeNull();

    expect(
      ownerChoiceValueOf({ kind: 'user', id: 'u1', name: 'Hugo Testeur' }),
    ).toBe('user:u1');
    expect(
      ownerChoiceValueOf({ kind: 'external', id: 'e1', name: 'Zoé Externe' }),
    ).toBe('external:e1');
    expect(ownerChoiceValueOf({ kind: 'name', name: 'Gaëtan Invité' })).toBe(
      'other',
    );
  });
});

describe('actionStatusLabelOf', () => {
  it('ITEM-R9: the label of each action status', () => {
    expect(actionStatusLabelOf('open')).toBe('À faire');
    expect(actionStatusLabelOf('done')).toBe('Fait');
    expect(actionStatusLabelOf('dropped')).toBe('Abandonné');
  });
});

describe('itemEditPlanOf', () => {
  const colleagueOwner = {
    kind: 'user',
    id: 'u1',
    name: 'Hugo Testeur',
  } as const;
  const freeNameOwner = { kind: 'name', name: 'Gaëtan Invité' } as const;
  const item = {
    type: 'action',
    text: 'Envoyer le devis',
    owner: colleagueOwner,
    dueText: 'vendredi',
    dueDate: '2026-03-06',
    actionStatus: 'open',
  } as const;
  const unchangedForm = {
    text: item.text,
    choice: 'user:u1',
    otherName: '',
    dueText: 'vendredi',
    dueDate: '2026-03-06',
    actionStatus: 'open',
  } as const;

  it('ITEM-R8, ITEM-R9, ITEM-R18: the edit form of an action sends the deadline and the status only when they changed', () => {
    expect(
      itemEditPlanOf(item, { ...unchangedForm, dueText: '  lundi prochain ' }),
    ).toEqual({ kind: 'changes', body: { dueText: 'lundi prochain' } });
    expect(itemEditPlanOf(item, { ...unchangedForm, dueText: '   ' })).toEqual({
      kind: 'changes',
      body: { dueText: null },
    });
    expect(itemEditPlanOf(item, { ...unchangedForm, dueDate: '' })).toEqual({
      kind: 'changes',
      body: { dueDate: null },
    });
    expect(
      itemEditPlanOf(item, { ...unchangedForm, dueDate: '2026-04-01' }),
    ).toEqual({ kind: 'changes', body: { dueDate: '2026-04-01' } });
    expect(
      itemEditPlanOf(item, { ...unchangedForm, actionStatus: 'done' }),
    ).toEqual({ kind: 'changes', body: { actionStatus: 'done' } });
    expect(
      itemEditPlanOf(item, {
        ...unchangedForm,
        text: 'Envoyer le devis signé',
        dueDate: '2026-04-01',
        actionStatus: 'dropped',
      }),
    ).toEqual({
      kind: 'changes',
      body: {
        text: 'Envoyer le devis signé',
        dueDate: '2026-04-01',
        actionStatus: 'dropped',
      },
    });

    // Unchanged: not in the body, and nothing to send.
    expect(itemEditPlanOf(item, unchangedForm)).toEqual({ kind: 'unchanged' });
    expect(
      itemEditPlanOf(item, { ...unchangedForm, dueText: ' vendredi ' }),
    ).toEqual({ kind: 'unchanged' });
    const textOnly = itemEditPlanOf(item, {
      ...unchangedForm,
      text: 'Autre texte',
    });
    expect(textOnly).toEqual({
      kind: 'changes',
      body: { text: 'Autre texte' },
    });

    // A stored deadline text with spaces around it, opened in the form with
    // its initial value, is unchanged.
    const spacedDeadline = { ...item, dueText: ' vendredi ' };
    expect(
      itemEditPlanOf(spacedDeadline, {
        ...unchangedForm,
        dueText: spacedDeadline.dueText,
      }),
    ).toEqual({ kind: 'unchanged' });

    // No deadline before: blank stays blank, nothing sent.
    const noDeadline = { ...item, dueText: null, dueDate: null };
    expect(
      itemEditPlanOf(noDeadline, {
        ...unchangedForm,
        dueText: '',
        dueDate: '',
      }),
    ).toEqual({ kind: 'unchanged' });
    expect(
      itemEditPlanOf(noDeadline, {
        ...unchangedForm,
        dueText: 'demain',
        dueDate: '',
      }),
    ).toEqual({ kind: 'changes', body: { dueText: 'demain' } });

    // A decision never sends them.
    const decision = {
      ...item,
      type: 'decision',
      dueText: null,
      dueDate: null,
      actionStatus: null,
    } as const;
    expect(
      itemEditPlanOf(decision, {
        ...unchangedForm,
        dueText: 'vendredi',
        dueDate: '2026-03-06',
        actionStatus: 'done',
      }),
    ).toEqual({ kind: 'unchanged' });
    expect(
      itemEditPlanOf(decision, {
        ...unchangedForm,
        text: 'Décision reformulée',
        dueText: 'vendredi',
        actionStatus: 'dropped',
      }),
    ).toEqual({ kind: 'changes', body: { text: 'Décision reformulée' } });
  });

  it('ITEM-R5, ITEM-R18: a correction of the text alone sends the text and no owner', () => {
    const plan = itemEditPlanOf(item, {
      ...unchangedForm,
      text: '  Envoyer le devis signé ',
    });

    expect(plan).toEqual({
      kind: 'changes',
      body: { text: 'Envoyer le devis signé' },
    });
    expect(plan.kind === 'changes' && 'owner' in plan.body).toBe(false);
  });

  it('ITEM-R18: a change of the owner alone sends the owner and no text', () => {
    const forms = [
      { choice: 'user:u2', otherName: '', owner: { userId: 'u2' } },
      {
        choice: 'external:e1',
        otherName: '',
        owner: { externalParticipantId: 'e1' },
      },
      {
        choice: 'other',
        otherName: ' Gaëtan Invité ',
        owner: { name: 'Gaëtan Invité' },
      },
    ];

    for (const { owner, ...choice } of forms) {
      const plan = itemEditPlanOf(item, { ...unchangedForm, ...choice });

      expect(plan, choice.choice).toEqual({ kind: 'changes', body: { owner } });
      expect(plan.kind === 'changes' && 'text' in plan.body).toBe(false);
    }
  });

  it('ITEM-R18: a change of both sends both', () => {
    expect(
      itemEditPlanOf(item, {
        ...unchangedForm,
        text: 'Envoyer le devis signé',
        choice: 'external:e1',
        otherName: '',
      }),
    ).toEqual({
      kind: 'changes',
      body: {
        text: 'Envoyer le devis signé',
        owner: { externalParticipantId: 'e1' },
      },
    });
  });

  it('ITEM-R18: nothing changed is unchanged, spaces around the text and a same free name included', () => {
    expect(itemEditPlanOf(item, unchangedForm)).toEqual({ kind: 'unchanged' });
    expect(
      itemEditPlanOf(item, { ...unchangedForm, text: '  Envoyer le devis  ' }),
    ).toEqual({ kind: 'unchanged' });

    // A stored text with spaces around it, opened with its initial value.
    const spacedText = { ...item, text: '  Envoyer le devis  ' };
    expect(
      itemEditPlanOf(spacedText, { ...unchangedForm, text: spacedText.text }),
    ).toEqual({ kind: 'unchanged' });

    const namedItem = { ...item, owner: freeNameOwner };
    const sameName = {
      ...unchangedForm,
      choice: 'other',
      otherName: ' Gaëtan Invité ',
    };
    expect(itemEditPlanOf(namedItem, sameName)).toEqual({ kind: 'unchanged' });
    expect(
      itemEditPlanOf(namedItem, { ...sameName, otherName: 'Autre Invité' }),
    ).toEqual({ kind: 'changes', body: { owner: { name: 'Autre Invité' } } });
  });

  it('ITEM-R18: a blank text, or the choice other with a blank name, is invalid', () => {
    expect(itemEditPlanOf(item, { ...unchangedForm, text: '   ' })).toEqual({
      kind: 'invalid',
    });
    expect(itemEditPlanOf(item, { ...unchangedForm, text: '' })).toEqual({
      kind: 'invalid',
    });
    expect(
      itemEditPlanOf(item, {
        ...unchangedForm,
        choice: 'other',
        otherName: '  ',
      }),
    ).toEqual({ kind: 'invalid' });
    expect(
      itemEditPlanOf(
        { ...item, owner: freeNameOwner },
        { ...unchangedForm, choice: 'other', otherName: '' },
      ),
    ).toEqual({ kind: 'invalid' });
  });

  it('ITEM-R18: the item and the form are not mutated', () => {
    const itemBefore = structuredClone(item);
    const form = {
      ...unchangedForm,
      text: ' Autre texte ',
      choice: 'other',
      otherName: ' Nom ',
      dueText: ' lundi ',
    };
    const formBefore = structuredClone(form);

    itemEditPlanOf(item, form);

    expect(item).toEqual(itemBefore);
    expect(form).toEqual(formBefore);
  });
});

describe('newItemPlanOf', () => {
  const form = {
    type: 'action',
    text: 'Commander le houblon',
    choice: 'user:u1',
    otherName: '',
    dueText: '',
    dueDate: '',
  } as const;

  it('ITEM-R20: the add form sends the type, the text, the owner and, for an action, the deadline', () => {
    expect(NEW_ITEM_NO_OWNER_CHOICE).toBe('');
    expect(newItemPlanOf(form)).toEqual({
      kind: 'ready',
      body: {
        type: 'action',
        text: 'Commander le houblon',
        owner: { userId: 'u1' },
      },
    });
    expect(
      newItemPlanOf({
        ...form,
        text: '  Commander le houblon  ',
        choice: 'external:e1',
        dueText: '  avant vendredi ',
        dueDate: '2026-03-06',
      }),
    ).toEqual({
      kind: 'ready',
      body: {
        type: 'action',
        text: 'Commander le houblon',
        owner: { externalParticipantId: 'e1' },
        dueText: 'avant vendredi',
        dueDate: '2026-03-06',
      },
    });
    // A blank deadline text is not sent; a date alone is.
    const dateOnly = newItemPlanOf({
      ...form,
      dueText: '   ',
      dueDate: '2026-03-06',
    });
    expect(dateOnly).toEqual({
      kind: 'ready',
      body: {
        type: 'action',
        text: 'Commander le houblon',
        owner: { userId: 'u1' },
        dueDate: '2026-03-06',
      },
    });
    expect(dateOnly.kind === 'ready' && 'dueText' in dateOnly.body).toBe(false);

    // A decision never carries a deadline, even typed.
    const decision = newItemPlanOf({
      ...form,
      type: 'decision',
      choice: 'other',
      otherName: ' Gaëtan Invité ',
      dueText: 'vendredi',
      dueDate: '2026-03-06',
    });
    expect(decision).toEqual({
      kind: 'ready',
      body: {
        type: 'decision',
        text: 'Commander le houblon',
        owner: { name: 'Gaëtan Invité' },
      },
    });

    // Invalid: blank text, no owner chosen, other with a blank name.
    expect(newItemPlanOf({ ...form, text: '   ' })).toEqual({
      kind: 'invalid',
    });
    expect(newItemPlanOf({ ...form, text: '' })).toEqual({ kind: 'invalid' });
    expect(
      newItemPlanOf({ ...form, choice: NEW_ITEM_NO_OWNER_CHOICE }),
    ).toEqual({ kind: 'invalid' });
    expect(
      newItemPlanOf({ ...form, choice: 'other', otherName: '  ' }),
    ).toEqual({ kind: 'invalid' });
  });
});
