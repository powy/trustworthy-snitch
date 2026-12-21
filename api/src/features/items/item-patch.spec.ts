import {
  parseOwnerRequest,
  planItemPatch,
  type ItemBeforePatch,
  type ItemChanges,
  type ItemPatchPlan,
  type ItemPatchRequest,
  type OwnerCandidates,
  type ReviewState,
} from './item-patch.js';

const USER_ID = '0192f0a0-0000-7000-8000-000000000001';
const OTHER_USER_ID = '0192f0a0-0000-7000-8000-000000000002';
const EXTERNAL_ID = '0192f0a0-0000-7000-8000-000000000003';
const OTHER_EXTERNAL_ID = '0192f0a0-0000-7000-8000-000000000004';
const EDITOR_ID = '0192f0a0-0000-7000-8000-000000000005';
const NOW = new Date('2026-03-05T10:00:00.000Z');
const EDITOR = { userId: EDITOR_ID, now: NOW };

const ITEM: ItemBeforePatch = {
  type: 'action',
  ownerIsDefault: true,
  newerExtraction: true,
};

const CANDIDATES: OwnerCandidates = {
  userIds: new Set([USER_ID]),
  externalParticipantIds: new Set([EXTERNAL_ID]),
};

const NO_CANDIDATES: OwnerCandidates = {
  userIds: new Set(),
  externalParticipantIds: new Set(),
};

const REVIEW_STATES: readonly ReviewState[] = [
  'proposed',
  'validated',
  'rejected',
];

function changesOf(plan: ItemPatchPlan): ItemChanges {
  if (plan.kind !== 'changes') {
    throw new Error(`expected changes, got ${plan.kind}`);
  }
  return plan.changes;
}

function plan(
  request: ItemPatchRequest,
  candidates: OwnerCandidates = CANDIDATES,
  item: ItemBeforePatch = ITEM,
): ItemPatchPlan {
  return planItemPatch(item, request, candidates, EDITOR);
}

describe('planItemPatch', () => {
  it('ITEM-R4: an owner user of the organization, an external participant of the meeting, or a free name is accepted', () => {
    expect(changesOf(plan({ owner: { userId: USER_ID } })).owner).toEqual({
      userId: USER_ID,
      externalParticipantId: null,
      name: null,
    });
    expect(
      changesOf(plan({ owner: { externalParticipantId: EXTERNAL_ID } })).owner,
    ).toEqual({
      userId: null,
      externalParticipantId: EXTERNAL_ID,
      name: null,
    });
    expect(
      changesOf(plan({ owner: { name: '  Gaëtan Invité  ' } })).owner,
    ).toEqual({
      userId: null,
      externalParticipantId: null,
      name: 'Gaëtan Invité',
    });
  });

  it('ITEM-R4: an unknown user, an unknown external participant, an empty or blank name, a name of 201 characters answer invalid_owner', () => {
    const invalidOwners = [
      { userId: OTHER_USER_ID },
      { externalParticipantId: OTHER_EXTERNAL_ID },
      // An id of the other kind is not a candidate of this kind.
      { userId: EXTERNAL_ID },
      { externalParticipantId: USER_ID },
      { name: '' },
      { name: '   ' },
      { name: 'x'.repeat(201) },
      { name: ` ${'x'.repeat(201)} ` },
      { name: 'Nom\u0000piégé' },
    ];

    for (const owner of invalidOwners) {
      expect(plan({ owner }), JSON.stringify(owner)).toEqual({
        kind: 'invalid_owner',
      });
    }
    expect(plan({ owner: { userId: USER_ID } }, NO_CANDIDATES)).toEqual({
      kind: 'invalid_owner',
    });

    const longestName = 'x'.repeat(200);
    expect(changesOf(plan({ owner: { name: longestName } })).owner?.name).toBe(
      longestName,
    );
    expect(
      changesOf(plan({ owner: { name: ` ${longestName} ` } })).owner?.name,
    ).toBe(longestName);
  });

  it('ITEM-R5: setting the owner removes the default-owner mark, even to the same owner', () => {
    expect(changesOf(plan({ owner: { userId: USER_ID } })).ownerIsDefault).toBe(
      false,
    );
    expect(
      changesOf(plan({ owner: { externalParticipantId: EXTERNAL_ID } }))
        .ownerIsDefault,
    ).toBe(false);
    expect(
      changesOf(plan({ owner: { name: 'Gaëtan Invité' } })).ownerIsDefault,
    ).toBe(false);
    // The item's owner is already this user, chosen by default.
    expect(
      changesOf(
        plan({ owner: { userId: USER_ID } }, CANDIDATES, {
          ...ITEM,
          ownerIsDefault: true,
        }),
      ).ownerIsDefault,
    ).toBe(false);
  });

  it('ITEM-R6: the review state is set to each state from each state', () => {
    // The state before is not an input of the rule: any state is reachable
    // from any state, whatever the item's marks.
    const itemsBefore: readonly ItemBeforePatch[] = [
      ITEM,
      { type: 'decision', ownerIsDefault: false, newerExtraction: false },
    ];

    for (const item of itemsBefore) {
      for (const reviewState of REVIEW_STATES) {
        const changes = changesOf(plan({ reviewState }, CANDIDATES, item));

        expect(changes.reviewState, reviewState).toBe(reviewState);
      }
    }
  });

  it('ITEM-R7: validating removes the default-owner and newer-extraction marks; proposing or rejecting removes none', () => {
    const validated = changesOf(plan({ reviewState: 'validated' }));
    expect(validated.ownerIsDefault).toBe(false);
    expect(validated.newerExtraction).toBe(false);

    for (const reviewState of ['proposed', 'rejected'] as const) {
      const changes = changesOf(plan({ reviewState }));
      expect(changes, reviewState).not.toHaveProperty('ownerIsDefault');
      expect(changes, reviewState).not.toHaveProperty('newerExtraction');
    }

    const newerOnly = changesOf(
      plan({ reviewState: 'validated' }, CANDIDATES, {
        ...ITEM,
        ownerIsDefault: false,
        newerExtraction: true,
      }),
    );
    expect(newerOnly.newerExtraction).toBe(false);
  });

  it('ITEM-R2: every change is marked touched by a human, with its editor and time', () => {
    const requests: readonly ItemPatchRequest[] = [
      { text: 'Nouveau texte' },
      { owner: { userId: USER_ID } },
      { reviewState: 'rejected' },
      {
        text: 'Autre texte',
        owner: { name: 'Gaëtan' },
        reviewState: 'validated',
      },
    ];

    for (const request of requests) {
      const changes = changesOf(plan(request));

      expect(changes.touchedByHuman, JSON.stringify(request)).toBe(true);
      expect(changes.lastEditedBy, JSON.stringify(request)).toBe(EDITOR_ID);
      expect(changes.lastEditedAt, JSON.stringify(request)).toEqual(NOW);
    }
  });

  it('ITEM-R12: fields not sent are not written', () => {
    const item: ItemBeforePatch = { ...ITEM };
    const request: ItemPatchRequest = { text: 'Texte seul' };
    const requestBefore = structuredClone(request);
    const itemBefore = structuredClone(item);
    const candidatesBefore = [...CANDIDATES.userIds];

    const changes = changesOf(planItemPatch(item, request, CANDIDATES, EDITOR));

    expect(changes.text).toBe('Texte seul');
    expect(Object.keys(changes).sort()).toEqual([
      'lastEditedAt',
      'lastEditedBy',
      'text',
      'touchedByHuman',
    ]);
    expect(request).toEqual(requestBefore);
    expect(item).toEqual(itemBefore);
    expect([...CANDIDATES.userIds]).toEqual(candidatesBefore);

    const ownerOnly = changesOf(plan({ owner: { userId: USER_ID } }));
    expect(ownerOnly).not.toHaveProperty('text');
    expect(ownerOnly).not.toHaveProperty('reviewState');
    expect(ownerOnly).not.toHaveProperty('newerExtraction');
    const stateOnly = changesOf(plan({ reviewState: 'rejected' }));
    expect(stateOnly).not.toHaveProperty('text');
    expect(stateOnly).not.toHaveProperty('owner');
  });

  it('ITEM-R12: the request and the editor are not mutated', () => {
    const request: ItemPatchRequest = {
      text: 'Texte',
      owner: { name: '  Gaëtan  ' },
      reviewState: 'validated',
    };
    const editor = { userId: EDITOR_ID, now: new Date(NOW) };
    const requestBefore = structuredClone(request);

    planItemPatch(ITEM, request, CANDIDATES, editor);

    expect(request).toEqual(requestBefore);
    expect(editor.now).toEqual(NOW);
  });
});

describe('parseOwnerRequest', () => {
  it('ITEM-R4: only the three forms with exactly one key are an owner', () => {
    expect(parseOwnerRequest({ userId: USER_ID })).toEqual({ userId: USER_ID });
    expect(parseOwnerRequest({ externalParticipantId: EXTERNAL_ID })).toEqual({
      externalParticipantId: EXTERNAL_ID,
    });
    expect(parseOwnerRequest({ name: 'Gaëtan Invité' })).toEqual({
      name: 'Gaëtan Invité',
    });

    const notOwners: readonly unknown[] = [
      null,
      undefined,
      'Gaëtan',
      42,
      [],
      {},
      { userId: USER_ID, name: 'Gaëtan' },
      { userId: USER_ID, externalParticipantId: EXTERNAL_ID },
      { userId: 'not-a-uuid' },
      { externalParticipantId: 'not-a-uuid' },
      { userId: 42 },
      { name: 42 },
      { name: null },
      { name: 'Gaëtan', extra: true },
      { userId: USER_ID, extra: true },
    ];
    for (const value of notOwners) {
      expect(parseOwnerRequest(value), JSON.stringify(value)).toBeNull();
    }
  });
});
