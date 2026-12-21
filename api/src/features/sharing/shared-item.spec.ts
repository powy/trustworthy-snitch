import {
  sharedItemFrom,
  sharedItemOf,
  type SharedItemRow,
} from './shared-item.js';

const MEETING_ID = 'meeting-1';

function rowOf(fields: Partial<SharedItemRow> = {}): SharedItemRow {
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
    sharedByName: 'Hugo Testeur',
    sharedAt: new Date('2026-03-03T10:30:15.250Z'),
    ...fields,
  };
}

describe('sharedItemOf', () => {
  it('SHARE-R7: the meeting id is null without a granted access', () => {
    const item = sharedItemOf(rowOf(), null);

    expect(item.meeting.id).toBeNull();
  });

  it('SHARE-R6: the meeting id is given with a member access, whatever its reason', () => {
    const asParticipant = sharedItemOf(rowOf(), {
      access: 'member',
      accessReason: 'participant',
    });
    const asRecipient = sharedItemOf(rowOf(), {
      access: 'member',
      accessReason: 'shared',
    });

    expect(asParticipant.meeting.id).toBe(MEETING_ID);
    expect(asRecipient.meeting.id).toBe(MEETING_ID);
  });

  it('SHARE-R7: the shared item has exactly the keys of the contract', () => {
    const item = sharedItemOf(rowOf(), {
      access: 'member',
      accessReason: 'participant',
    });

    expect(Object.keys(item).sort()).toEqual(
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
    expect(Object.keys(item.meeting).sort()).toEqual([
      'id',
      'startedAt',
      'title',
    ]);
    expect(Object.keys(item.sharedBy ?? {})).toEqual(['name']);
  });

  it('SHARE-R7: the owner is a kind and a name, with no identifier, for each kind', () => {
    for (const ownerKind of ['user', 'external', 'name'] as const) {
      const item = sharedItemOf(
        rowOf({ ownerKind, ownerName: `Responsable ${ownerKind}` }),
        null,
      );

      expect(item.owner).toEqual({
        kind: ownerKind,
        name: `Responsable ${ownerKind}`,
      });
      expect(Object.keys(item.owner).sort()).toEqual(['kind', 'name']);
    }
  });

  it('SHARE-R6: the sharer’s name, the share time, the meeting’s title and date are mapped, dates as ISO strings', () => {
    const item = sharedItemOf(rowOf(), null);

    expect(item.sharedBy).toEqual({ name: 'Hugo Testeur' });
    expect(item.sharedAt).toBe('2026-03-03T10:30:15.250Z');
    expect(item.meeting.title).toBe('Comité des recettes');
    expect(item.meeting.startedAt).toBe('2026-03-02T09:00:00.000Z');
  });

  it('SHARE-R6: the fields of the item are carried as they are, a decision included', () => {
    const decision = sharedItemOf(
      rowOf({
        type: 'decision',
        text: 'Garder le papier recyclé',
        dueText: null,
        dueDate: null,
        actionStatus: null,
        reviewState: 'rejected',
      }),
      null,
    );

    expect(decision).toMatchObject({
      id: 'item-1',
      type: 'decision',
      text: 'Garder le papier recyclé',
      dueText: null,
      dueDate: null,
      actionStatus: null,
      reviewState: 'rejected',
    });
  });
});

describe('sharedItemFrom', () => {
  const member = { access: 'member', accessReason: 'participant' } as const;

  it('SHARE-R10: without a share, sharedBy and sharedAt are null', () => {
    const {
      sharedByName: _sharedByName,
      sharedAt: _sharedAt,
      ...fields
    } = rowOf();

    const item = sharedItemFrom(fields, member, null);

    expect(item.sharedBy).toBeNull();
    expect(item.sharedAt).toBeNull();
    expect(item.meeting.id).toBe(MEETING_ID);
    expect(item.text).toBe('Envoyer le devis');
  });

  it('SHARE-R10: sharedItemOf gives what sharedItemFrom gives with the row’s share', () => {
    const row = rowOf();
    const { sharedByName: _sharedByName, sharedAt: _sharedAt, ...fields } = row;

    for (const grantedAccess of [null, member]) {
      expect(sharedItemOf(row, grantedAccess)).toEqual(
        sharedItemFrom(fields, grantedAccess, {
          sharedByName: row.sharedByName,
          sharedAt: row.sharedAt,
        }),
      );
    }
  });
});
