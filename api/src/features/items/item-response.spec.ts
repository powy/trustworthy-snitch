import { itemResponseOf, type ItemRow } from './item-response.js';

function rowOf(fields: Partial<ItemRow> = {}): ItemRow {
  return {
    id: 'item-1',
    type: 'action',
    text: 'Envoyer le devis',
    ownerUserId: null,
    ownerUserName: null,
    ownerExternalParticipantId: null,
    ownerExternalParticipantName: null,
    ownerName: 'Speaker 1',
    ownerIsDefault: false,
    dueText: 'vendredi',
    dueDate: '2026-03-06',
    actionStatus: 'open',
    reviewState: 'proposed',
    origin: 'machine',
    newerExtraction: false,
    sourceTurns: [1, 2],
    lastEditedByName: null,
    lastEditedAt: null,
    ...fields,
  };
}

describe('itemResponseOf', () => {
  it('EXT-R18: a user owner has its kind, id and name', () => {
    const response = itemResponseOf(
      rowOf({
        ownerUserId: 'user-ismael',
        ownerUserName: 'Ismaël Testeur',
        ownerName: null,
        ownerIsDefault: true,
      }),
    );

    expect(response.owner).toEqual({
      kind: 'user',
      id: 'user-ismael',
      name: 'Ismaël Testeur',
    });
    expect(response.ownerIsDefault).toBe(true);
  });

  it('EXT-R18: an external participant owner has its kind, id and name', () => {
    const response = itemResponseOf(
      rowOf({
        ownerExternalParticipantId: 'external-zoe',
        ownerExternalParticipantName: 'Zoé Externe',
        ownerName: null,
      }),
    );

    expect(response.owner).toEqual({
      kind: 'external',
      id: 'external-zoe',
      name: 'Zoé Externe',
    });
  });

  it('EXT-R18: a free-text owner has its kind and name and no id key', () => {
    const response = itemResponseOf(rowOf({ ownerName: 'Jeanne' }));

    expect(response.owner).toEqual({ kind: 'name', name: 'Jeanne' });
    expect(Object.keys(response.owner)).toEqual(['kind', 'name']);
  });

  it('EXT-R18: the due date is a string, the sources keep their order, an item never edited has no editor', () => {
    const response = itemResponseOf(rowOf());

    expect(response).toEqual({
      id: 'item-1',
      type: 'action',
      text: 'Envoyer le devis',
      owner: { kind: 'name', name: 'Speaker 1' },
      ownerIsDefault: false,
      dueText: 'vendredi',
      dueDate: '2026-03-06',
      actionStatus: 'open',
      reviewState: 'proposed',
      origin: 'machine',
      newerExtraction: false,
      sourceTurns: [1, 2],
      lastEditedBy: null,
      lastEditedAt: null,
    });
  });

  it('EXT-R18: the last editor is named and the edit time is an ISO string', () => {
    const response = itemResponseOf(
      rowOf({
        lastEditedByName: 'Jeanne Testeur',
        lastEditedAt: new Date('2026-03-01T10:30:00Z'),
      }),
    );

    expect(response.lastEditedBy).toEqual({ name: 'Jeanne Testeur' });
    expect(response.lastEditedAt).toBe('2026-03-01T10:30:00.000Z');
  });
});
