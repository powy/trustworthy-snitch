import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '@/messages/fr';
import { formatTurnTime } from '../meetings/format.ts';
import {
  dueLabelOf,
  itemMarksOf,
  originLabelOf,
  ownerChoiceValueOf,
  ownerChoicesOf,
  ownerRequestOf,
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
    expect(originLabelOf({ origin: 'machine' })).toBe(
      messages.items.origin.machine,
    );
    expect(originLabelOf({ origin: 'human' })).toBe(
      messages.items.origin.human,
    );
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
