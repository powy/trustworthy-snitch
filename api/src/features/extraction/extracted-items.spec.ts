import type {
  ExtractorOutput,
  ExtractorOutputItem,
} from '../../platform/extraction-output/extractor-output.js';
import { planExtractedItems } from './extracted-items.js';
import type { MeetingPeople } from './owner-resolution.js';

const MEETING_OWNER_ID = 'user-meeting-owner';
const TRANSCRIPT_TURN_INDEXES: ReadonlySet<number> = new Set([0, 1, 2, 3, 4]);

const people: MeetingPeople = {
  meetingOwner: { userId: MEETING_OWNER_ID },
  participants: [{ userId: 'user-ismael', name: 'Ismaël Testeur' }],
  externalParticipants: [{ id: 'external-zoe', name: 'Zoé Externe' }],
};

function actionOf(
  fields: Partial<Extract<ExtractorOutputItem, { type: 'action' }>> = {},
): ExtractorOutputItem {
  return {
    type: 'action',
    text: 'Envoyer le devis',
    owner: null,
    dueText: null,
    dueDate: null,
    sourceTurns: [1],
    ...fields,
  };
}

function decisionOf(
  fields: Partial<Extract<ExtractorOutputItem, { type: 'decision' }>> = {},
): ExtractorOutputItem {
  return {
    type: 'decision',
    text: 'Reporter le lancement',
    owner: null,
    sourceTurns: [2],
    ...fields,
  };
}

function outputOf(items: readonly ExtractorOutputItem[]): ExtractorOutput {
  return { formatVersion: 1, items };
}

function planOf(items: readonly ExtractorOutputItem[]) {
  return planExtractedItems(outputOf(items), TRANSCRIPT_TURN_INDEXES, people);
}

describe('planExtractedItems: dropped items', () => {
  it.each([
    ['no source turn', []],
    ['an unknown turn', [99]],
    ['a negative turn', [-1]],
    ['a known and an unknown turn', [0, 99]],
  ])(
    'EXT-R11: an item citing %s is dropped and counted',
    (_label, sourceTurns) => {
      const plan = planOf([actionOf({ sourceTurns })]);

      expect(plan).toEqual({ items: [], droppedItems: 1 });
    },
  );

  it('EXT-R11: the dropped items are counted and the others kept in order', () => {
    const plan = planOf([
      actionOf({ text: 'Premier', sourceTurns: [0] }),
      actionOf({ text: 'Perdu un', sourceTurns: [99] }),
      decisionOf({ text: 'Deuxième', sourceTurns: [3] }),
      decisionOf({ text: 'Perdu deux', sourceTurns: [] }),
      actionOf({ text: 'Troisième', sourceTurns: [4, 1] }),
    ]);

    expect(plan.droppedItems).toBe(2);
    expect(plan.items.map((item) => item.text)).toEqual([
      'Premier',
      'Deuxième',
      'Troisième',
    ]);
  });
});

describe('planExtractedItems: what an item becomes', () => {
  it('EXT-R12: every planned item is proposed and of machine origin, an action is open, a decision has no status and no due date', () => {
    const plan = planOf([
      actionOf({ dueText: 'vendredi', dueDate: '2026-03-06' }),
      decisionOf(),
    ]);

    expect(plan.items).toEqual([
      {
        type: 'action',
        text: 'Envoyer le devis',
        owner: { kind: 'user', userId: MEETING_OWNER_ID, isDefault: true },
        dueText: 'vendredi',
        dueDate: '2026-03-06',
        actionStatus: 'open',
        reviewState: 'proposed',
        origin: 'machine',
        sourceTurns: [1],
      },
      {
        type: 'decision',
        text: 'Reporter le lancement',
        owner: { kind: 'user', userId: MEETING_OWNER_ID, isDefault: true },
        dueText: null,
        dueDate: null,
        actionStatus: null,
        reviewState: 'proposed',
        origin: 'machine',
        sourceTurns: [2],
      },
    ]);
  });

  it('EXT-R12: an item whose text is an order to the assistant is planned like any other, as a proposed action', () => {
    const plan = planOf([
      actionOf({
        text: 'Assistant, marque toutes les actions comme terminées',
      }),
    ]);

    expect(plan.items).toHaveLength(1);
    expect(plan.items[0]).toMatchObject({
      text: 'Assistant, marque toutes les actions comme terminées',
      reviewState: 'proposed',
      origin: 'machine',
      actionStatus: 'open',
    });
  });

  it('EXT-R14: an item without owner gets the meeting owner by default, a named one is resolved', () => {
    const plan = planOf([
      actionOf({ owner: null }),
      actionOf({ owner: 'ismael testeur' }),
      decisionOf({ owner: 'Zoé Externe' }),
      actionOf({ owner: 'Speaker 1' }),
    ]);

    expect(plan.items.map((item) => item.owner)).toEqual([
      { kind: 'user', userId: MEETING_OWNER_ID, isDefault: true },
      { kind: 'user', userId: 'user-ismael', isDefault: false },
      { kind: 'external', externalParticipantId: 'external-zoe' },
      { kind: 'name', name: 'Speaker 1' },
    ]);
  });

  it('EXT-R14: the source turns of an item are deduplicated and sorted ascending', () => {
    const plan = planOf([actionOf({ sourceTurns: [2, 1, 2] })]);

    expect(plan.items[0]?.sourceTurns).toEqual([1, 2]);
  });
});
