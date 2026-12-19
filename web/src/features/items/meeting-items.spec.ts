import { describe, expect, it } from 'vitest';
import { messages } from '@/messages/fr';
import { dueLabelOf, splitItemsByType } from './meeting-items.ts';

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
});
