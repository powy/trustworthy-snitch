import {
  myActionsOf,
  type MyActionCandidate,
  type MyActionRow,
} from './my-actions.js';
import type { ItemShareFacts } from './shared-item.js';

const MEETING_ID = 'meeting-1';
const SHARE: ItemShareFacts = {
  sharedByName: 'Hugo Testeur',
  sharedAt: new Date('2026-03-03T10:30:15.250Z'),
};

function rowOf(fields: Partial<MyActionRow> = {}): MyActionRow {
  return {
    id: 'item-1',
    type: 'action',
    text: 'Envoyer le devis',
    ownerKind: 'user',
    ownerName: 'Ismaël Testeur',
    dueText: 'vendredi',
    dueDate: '2026-03-06',
    actionStatus: 'open',
    reviewState: 'validated',
    meetingId: MEETING_ID,
    meetingTitle: 'Comité des recettes',
    meetingStartedAt: new Date('2026-03-02T09:00:00Z'),
    share: null,
    ...fields,
  };
}

function memberCandidateOf(
  fields: Partial<MyActionRow> = {},
): MyActionCandidate {
  return {
    row: rowOf(fields),
    grantedAccess: { access: 'member', accessReason: 'participant' },
  };
}

describe('myActionsOf', () => {
  it('SHARE-R10: an action of a meeting the user is a member of is kept with no sharer, whatever the access reason, even when it was also shared', () => {
    for (const accessReason of ['participant', 'shared'] as const) {
      for (const share of [null, SHARE]) {
        const [action, ...others] = myActionsOf([
          {
            row: rowOf({ share }),
            grantedAccess: { access: 'member', accessReason },
          },
        ]);

        const label = `${accessReason}, share ${share === null ? 'null' : 'set'}`;
        expect(others, label).toEqual([]);
        expect(action?.sharedBy, label).toBeNull();
        expect(action?.sharedAt, label).toBeNull();
        expect(action?.meeting.id, label).toBe(MEETING_ID);
      }
    }
  });

  it('SHARE-R10: an action shared with the user without access to its meeting is kept with who shared it and when, and no meeting id', () => {
    const actions = myActionsOf([
      { row: rowOf({ share: SHARE }), grantedAccess: null },
    ]);

    expect(actions).toHaveLength(1);
    expect(actions[0]?.sharedBy).toEqual({ name: 'Hugo Testeur' });
    expect(actions[0]?.sharedAt).toBe('2026-03-03T10:30:15.250Z');
    expect(actions[0]?.meeting.id).toBeNull();
    expect(actions[0]?.meeting.title).toBe('Comité des recettes');
  });

  it('SHARE-R11: an action without access and without share is dropped', () => {
    const dropped: MyActionCandidate = {
      row: rowOf({ id: 'item-dropped', share: null }),
      grantedAccess: null,
    };

    expect(myActionsOf([dropped])).toEqual([]);
    const kept = myActionsOf([
      memberCandidateOf({ id: 'item-member' }),
      dropped,
      { row: rowOf({ id: 'item-shared', share: SHARE }), grantedAccess: null },
    ]);
    expect(kept.map(({ id }) => id).sort()).toEqual([
      'item-member',
      'item-shared',
    ]);
  });

  it('SHARE-R10: the soonest deadline comes first and those without a date last; ties by meeting start, then by id', () => {
    const march = (day: number) => new Date(`2026-03-0${day}T09:00:00Z`);
    const shuffled = [
      memberCandidateOf({
        id: 'item-1',
        dueDate: null,
        meetingStartedAt: march(5),
      }),
      memberCandidateOf({
        id: 'item-7',
        dueDate: '2026-03-06',
        meetingStartedAt: march(2),
      }),
      memberCandidateOf({
        id: 'item-4',
        dueDate: '2026-03-10',
        meetingStartedAt: march(1),
      }),
      memberCandidateOf({
        id: 'item-6',
        dueDate: null,
        meetingStartedAt: march(1),
      }),
      memberCandidateOf({
        id: 'item-2',
        dueDate: '2026-03-06',
        meetingStartedAt: march(2),
      }),
      memberCandidateOf({
        id: 'item-9',
        dueDate: '2026-03-06',
        meetingStartedAt: march(1),
      }),
      memberCandidateOf({
        id: 'item-5',
        dueDate: '2026-03-04',
        meetingStartedAt: march(7),
      }),
    ];

    const actions = myActionsOf(shuffled);

    expect(actions.map(({ id }) => id)).toEqual([
      'item-5',
      'item-9',
      'item-2',
      'item-7',
      'item-4',
      'item-6',
      'item-1',
    ]);
    // The input is not reordered.
    expect(shuffled.map(({ row }) => row.id)).toEqual([
      'item-1',
      'item-7',
      'item-4',
      'item-6',
      'item-2',
      'item-9',
      'item-5',
    ]);
  });

  it('SHARE-R7, SHARE-R10: each action has exactly the keys of a shared item', () => {
    const actions = myActionsOf([
      memberCandidateOf({ id: 'item-member' }),
      { row: rowOf({ id: 'item-shared', share: SHARE }), grantedAccess: null },
    ]);

    expect(actions).toHaveLength(2);
    for (const action of actions) {
      expect(Object.keys(action).sort()).toEqual(
        [
          'id',
          'type',
          'text',
          'owner',
          'dueText',
          'dueDate',
          'actionStatus',
          'reviewState',
          'meeting',
          'sharedBy',
          'sharedAt',
        ].sort(),
      );
      expect(Object.keys(action.meeting).sort()).toEqual([
        'id',
        'startedAt',
        'title',
      ]);
    }
  });
});
