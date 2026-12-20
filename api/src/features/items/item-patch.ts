export type ReviewState = 'proposed' | 'validated' | 'rejected';

// The shape of an owner in a request, already parsed (ids are UUIDs).
export type OwnerRequest =
  | Readonly<{ userId: string }>
  | Readonly<{ externalParticipantId: string }>
  | Readonly<{ name: string }>;

export type ItemPatchRequest = Readonly<{
  // Already trimmed, 1..2000 (the body schema).
  text?: string;
  owner?: OwnerRequest;
  reviewState?: ReviewState;
}>;

// The item as it is before the change: what the rule reads.
export type ItemBeforePatch = Readonly<{
  type: 'action' | 'decision';
  ownerIsDefault: boolean;
  newerExtraction: boolean;
}>;

// The requested owner's ids that exist: a user of the item's organization, an
// external participant of the item's meeting. Loaded by the repository,
// holding at most the one requested id.
export type OwnerCandidates = Readonly<{
  userIds: ReadonlySet<string>;
  externalParticipantIds: ReadonlySet<string>;
}>;

// The columns a PATCH writes: only the fields sent, the marks it removes, and
// always touchedByHuman, lastEditedBy, lastEditedAt. An absent key is a column
// not written.
export type ItemChanges = Readonly<{
  text?: string;
  // Exactly one of the three is non-null.
  owner?: Readonly<{
    userId: string | null;
    externalParticipantId: string | null;
    name: string | null;
  }>;
  ownerIsDefault?: false;
  reviewState?: ReviewState;
  newerExtraction?: false;
  touchedByHuman: true;
  lastEditedBy: string;
  lastEditedAt: Date;
}>;

export type ItemPatchPlan =
  | Readonly<{ kind: 'changes'; changes: ItemChanges }>
  | Readonly<{ kind: 'invalid_owner' }>;

// ITEM-R1 to R7: from the item and the request to the columns to write, or an
// error.
export function planItemPatch(
  _item: ItemBeforePatch,
  _request: ItemPatchRequest,
  _ownerCandidates: OwnerCandidates,
  _editor: Readonly<{ userId: string; now: Date }>,
): ItemPatchPlan {
  throw new Error('not implemented');
}

// ITEM-R4: the owner of a request body (unknown) when it has one of the three
// forms, with exactly one key: { userId: uuid } | { externalParticipantId:
// uuid } | { name: string }. null otherwise (the route answers 422
// invalid_owner).
export function parseOwnerRequest(_value: unknown): OwnerRequest | null {
  throw new Error('not implemented');
}
