// An item as the repository reads it: the names come from joins on the owner
// user, the owner external participant and the last editor.
export type ItemRow = Readonly<{
  id: string;
  type: 'action' | 'decision';
  text: string;
  ownerUserId: string | null;
  ownerUserName: string | null;
  ownerExternalParticipantId: string | null;
  ownerExternalParticipantName: string | null;
  ownerName: string | null;
  ownerIsDefault: boolean;
  dueText: string | null;
  // YYYY-MM-DD.
  dueDate: string | null;
  actionStatus: 'open' | 'done' | 'dropped' | null;
  reviewState: 'proposed' | 'validated' | 'rejected';
  origin: 'machine' | 'human';
  newerExtraction: boolean;
  // Ascending.
  sourceTurns: readonly number[];
  lastEditedByName: string | null;
  lastEditedAt: Date | null;
}>;

export type ItemOwnerResponse =
  | Readonly<{ kind: 'user' | 'external'; id: string; name: string }>
  | Readonly<{ kind: 'name'; name: string }>;

export type ItemResponse = Readonly<{
  id: string;
  type: 'action' | 'decision';
  text: string;
  owner: ItemOwnerResponse;
  ownerIsDefault: boolean;
  dueText: string | null;
  dueDate: string | null;
  actionStatus: 'open' | 'done' | 'dropped' | null;
  reviewState: 'proposed' | 'validated' | 'rejected';
  origin: 'machine' | 'human';
  newerExtraction: boolean;
  sourceTurns: number[];
  lastEditedBy: Readonly<{ name: string }> | null;
  // ISO string.
  lastEditedAt: string | null;
}>;

// EXT-R18. The owner id is present for the kinds user and external, and the
// key is absent for the kind name.
function ownerResponseOf(row: ItemRow): ItemOwnerResponse {
  if (row.ownerUserId !== null && row.ownerUserName !== null) {
    return { kind: 'user', id: row.ownerUserId, name: row.ownerUserName };
  }
  if (
    row.ownerExternalParticipantId !== null &&
    row.ownerExternalParticipantName !== null
  ) {
    return {
      kind: 'external',
      id: row.ownerExternalParticipantId,
      name: row.ownerExternalParticipantName,
    };
  }
  if (row.ownerName !== null) {
    return { kind: 'name', name: row.ownerName };
  }
  throw new Error('An item has no owner.');
}

export function itemResponseOf(row: ItemRow): ItemResponse {
  return {
    id: row.id,
    type: row.type,
    text: row.text,
    owner: ownerResponseOf(row),
    ownerIsDefault: row.ownerIsDefault,
    dueText: row.dueText,
    dueDate: row.dueDate,
    actionStatus: row.actionStatus,
    reviewState: row.reviewState,
    origin: row.origin,
    newerExtraction: row.newerExtraction,
    sourceTurns: [...row.sourceTurns],
    lastEditedBy:
      row.lastEditedByName === null ? null : { name: row.lastEditedByName },
    lastEditedAt:
      row.lastEditedAt === null ? null : row.lastEditedAt.toISOString(),
  };
}
