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
export function itemResponseOf(_row: ItemRow): ItemResponse {
  throw new Error('not implemented');
}
