import type { OwnerCandidates } from './item-patch.js';
import {
  planNewItem,
  type NewItem,
  type NewItemPlan,
  type NewItemRequest,
} from './new-item.js';

const USER_ID = '0192f0a0-0000-7000-8000-000000000001';
const OTHER_USER_ID = '0192f0a0-0000-7000-8000-000000000002';
const EXTERNAL_ID = '0192f0a0-0000-7000-8000-000000000003';
const OTHER_EXTERNAL_ID = '0192f0a0-0000-7000-8000-000000000004';
const CREATOR_ID = '0192f0a0-0000-7000-8000-000000000005';
const NOW = new Date('2026-03-05T10:00:00.000Z');
const CREATOR = { userId: CREATOR_ID, now: NOW };

const CANDIDATES: OwnerCandidates = {
  userIds: new Set([USER_ID]),
  externalParticipantIds: new Set([EXTERNAL_ID]),
};

const NO_TURNS: ReadonlySet<number> = new Set();

const ACTION: NewItemRequest = {
  type: 'action',
  text: 'Commander le houblon',
  owner: { userId: USER_ID },
  sourceTurns: [],
};

function plan(
  request: NewItemRequest,
  existingTurns: ReadonlySet<number> = NO_TURNS,
  candidates: OwnerCandidates = CANDIDATES,
): NewItemPlan {
  return planNewItem(request, candidates, existingTurns, CREATOR);
}

function itemOf(result: NewItemPlan): NewItem {
  if (result.kind !== 'item') {
    throw new Error(`expected an item, got ${result.kind}`);
  }
  return result.item;
}

describe('planNewItem', () => {
  it('ITEM-R10: an action added by hand is validated, of human origin, open, with its owner, deadline and source turns', () => {
    const request: NewItemRequest = {
      ...ACTION,
      dueText: 'vendredi',
      dueDate: '2026-03-06',
      sourceTurns: [3, 1, 2],
    };

    const item = itemOf(plan(request, new Set([1, 2, 3])));

    expect(item).toEqual({
      type: 'action',
      text: 'Commander le houblon',
      owner: { userId: USER_ID, externalParticipantId: null, name: null },
      ownerIsDefault: false,
      dueText: 'vendredi',
      dueDate: '2026-03-06',
      actionStatus: 'open',
      reviewState: 'validated',
      origin: 'human',
      touchedByHuman: true,
      newerExtraction: false,
      lastEditedBy: CREATOR_ID,
      lastEditedAt: NOW,
      sourceTurns: [1, 2, 3],
    });

    // Absent deadline fields are null; an explicit null too.
    const bare = itemOf(plan(ACTION));
    expect(bare.dueText).toBeNull();
    expect(bare.dueDate).toBeNull();
    expect(bare.actionStatus).toBe('open');
    const explicitNull = itemOf(
      plan({ ...ACTION, dueText: null, dueDate: null }),
    );
    expect(explicitNull.dueText).toBeNull();
    expect(explicitNull.dueDate).toBeNull();
  });

  it('ITEM-R10: a decision added by hand has no status and no deadline', () => {
    const item = itemOf(
      plan({ ...ACTION, type: 'decision', text: 'Adopter le papier recyclé' }),
    );

    expect(item.type).toBe('decision');
    expect(item.actionStatus).toBeNull();
    expect(item.dueText).toBeNull();
    expect(item.dueDate).toBeNull();
    expect(item.reviewState).toBe('validated');
    expect(item.origin).toBe('human');
    expect(item.touchedByHuman).toBe(true);
    expect(item.ownerIsDefault).toBe(false);
    expect(item.newerExtraction).toBe(false);
  });

  it('ITEM-R4, ITEM-R10: the owner of an added item follows the owner rules', () => {
    expect(
      itemOf(plan({ ...ACTION, owner: { userId: USER_ID } })).owner,
    ).toEqual({ userId: USER_ID, externalParticipantId: null, name: null });
    expect(
      itemOf(plan({ ...ACTION, owner: { externalParticipantId: EXTERNAL_ID } }))
        .owner,
    ).toEqual({
      userId: null,
      externalParticipantId: EXTERNAL_ID,
      name: null,
    });
    expect(
      itemOf(plan({ ...ACTION, owner: { name: '  Gaëtan Invité  ' } })).owner,
    ).toEqual({
      userId: null,
      externalParticipantId: null,
      name: 'Gaëtan Invité',
    });

    const invalidOwners = [
      { userId: OTHER_USER_ID },
      { externalParticipantId: OTHER_EXTERNAL_ID },
      { userId: EXTERNAL_ID },
      { name: '' },
      { name: '   ' },
      { name: 'x'.repeat(201) },
    ];
    for (const owner of invalidOwners) {
      expect(plan({ ...ACTION, owner }), JSON.stringify(owner)).toEqual({
        kind: 'invalid_owner',
      });
    }
    expect(
      itemOf(plan({ ...ACTION, owner: { name: 'x'.repeat(200) } })).owner.name,
    ).toBe('x'.repeat(200));
  });

  it('ITEM-R8, ITEM-R10: a decision added with a deadline answers not_an_action', () => {
    const decision: NewItemRequest = { ...ACTION, type: 'decision' };
    const withDeadline: readonly NewItemRequest[] = [
      { ...decision, dueText: 'vendredi' },
      { ...decision, dueText: null },
      { ...decision, dueDate: '2026-03-06' },
      { ...decision, dueDate: null },
      { ...decision, dueText: 'vendredi', dueDate: '2026-03-06' },
    ];

    for (const request of withDeadline) {
      expect(plan(request), JSON.stringify(request)).toEqual({
        kind: 'not_an_action',
      });
    }
    // Checked before the owner.
    expect(
      plan({ ...decision, owner: { userId: OTHER_USER_ID }, dueText: 'x' }),
    ).toEqual({ kind: 'not_an_action' });
  });

  it('ITEM-R10: a source turn missing from the transcript answers invalid_source_turn', () => {
    expect(plan({ ...ACTION, sourceTurns: [1, 7] }, new Set([1, 2]))).toEqual({
      kind: 'invalid_source_turn',
    });
    expect(plan({ ...ACTION, sourceTurns: [0] })).toEqual({
      kind: 'invalid_source_turn',
    });
    expect(itemOf(plan({ ...ACTION, sourceTurns: [] })).sourceTurns).toEqual(
      [],
    );
    expect(
      itemOf(plan({ ...ACTION, sourceTurns: [2] }, new Set([2, 5])))
        .sourceTurns,
    ).toEqual([2]);

    const sourceTurns = [3, 1];
    const request: NewItemRequest = {
      ...ACTION,
      owner: { name: '  Gaëtan  ' },
      sourceTurns,
    };
    const requestBefore = structuredClone(request);
    const creator = { userId: CREATOR_ID, now: new Date(NOW) };
    const existing = new Set([1, 3]);

    planNewItem(request, CANDIDATES, existing, creator);

    expect(request).toEqual(requestBefore);
    expect(sourceTurns).toEqual([3, 1]);
    expect([...existing]).toEqual([1, 3]);
    expect(creator.now).toEqual(NOW);
  });
});
