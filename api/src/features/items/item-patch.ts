import { z } from 'zod';

export type ReviewState = 'proposed' | 'validated' | 'rejected';

// The shape of an owner in a request, already parsed (ids are UUIDs).
export type OwnerRequest =
  | Readonly<{ userId: string }>
  | Readonly<{ externalParticipantId: string }>
  | Readonly<{ name: string }>;

export type ActionStatus = 'open' | 'done' | 'dropped';

export type ItemPatchRequest = Readonly<{
  // Already trimmed, 1..2000 (the body schema).
  text?: string;
  owner?: OwnerRequest;
  reviewState?: ReviewState;
  // Already validated by the body schema: dueText trimmed 1..200, dueDate a
  // real calendar date YYYY-MM-DD. null clears the column.
  dueText?: string | null;
  dueDate?: string | null;
  actionStatus?: ActionStatus;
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
  dueText?: string | null;
  dueDate?: string | null;
  actionStatus?: ActionStatus;
  touchedByHuman: true;
  lastEditedBy: string;
  lastEditedAt: Date;
}>;

export type ItemPatchPlan =
  | Readonly<{ kind: 'changes'; changes: ItemChanges }>
  | Readonly<{ kind: 'invalid_owner' }>
  | Readonly<{ kind: 'not_an_action' }>;

const OWNER_NAME_MAX_LENGTH = 200;

const ownerRequestSchema = z.union([
  z.strictObject({ userId: z.uuid() }),
  z.strictObject({ externalParticipantId: z.uuid() }),
  z.strictObject({ name: z.string() }),
]);

// ITEM-R4: the owner of a request body (unknown) when it has one of the three
// forms, with exactly one key: { userId: uuid } | { externalParticipantId:
// uuid } | { name: string }. null otherwise (the route answers 422
// invalid_owner).
export function parseOwnerRequest(value: unknown): OwnerRequest | null {
  const parsed = ownerRequestSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export type OwnerColumns = NonNullable<ItemChanges['owner']>;

// ITEM-R4: the three owner columns with exactly one set, or null when the
// owner is not a candidate or the name is not 1 to 200 characters.
export function ownerColumnsOf(
  owner: OwnerRequest,
  ownerCandidates: OwnerCandidates,
): OwnerColumns | null {
  if ('userId' in owner) {
    return ownerCandidates.userIds.has(owner.userId)
      ? { userId: owner.userId, externalParticipantId: null, name: null }
      : null;
  }
  if ('externalParticipantId' in owner) {
    return ownerCandidates.externalParticipantIds.has(
      owner.externalParticipantId,
    )
      ? {
          userId: null,
          externalParticipantId: owner.externalParticipantId,
          name: null,
        }
      : null;
  }
  const name = owner.name.trim();
  // PostgreSQL cannot store a NUL character in a text column.
  const isStorableName =
    name.length >= 1 &&
    name.length <= OWNER_NAME_MAX_LENGTH &&
    !name.includes('\u0000');
  return isStorableName
    ? { userId: null, externalParticipantId: null, name }
    : null;
}

// ITEM-R1 to R7: from the item and the request to the columns to write, or an
// error. Only the fields sent are written (ITEM-R12).
export function planItemPatch(
  item: ItemBeforePatch,
  request: ItemPatchRequest,
  ownerCandidates: OwnerCandidates,
  editor: Readonly<{ userId: string; now: Date }>,
): ItemPatchPlan {
  // ITEM-R8: the deadline and the status exist on an action only; a key sent
  // with null counts.
  const sendsActionField =
    request.dueText !== undefined ||
    request.dueDate !== undefined ||
    request.actionStatus !== undefined;
  if (item.type === 'decision' && sendsActionField) {
    return { kind: 'not_an_action' };
  }
  const ownerColumns =
    request.owner === undefined
      ? undefined
      : ownerColumnsOf(request.owner, ownerCandidates);
  if (ownerColumns === null) {
    return { kind: 'invalid_owner' };
  }
  const isValidating = request.reviewState === 'validated';
  return {
    kind: 'changes',
    changes: {
      ...(request.text === undefined ? {} : { text: request.text }),
      ...(ownerColumns === undefined ? {} : { owner: ownerColumns }),
      // ITEM-R5, ITEM-R7: choosing an owner or validating removes the mark.
      ...(ownerColumns !== undefined || isValidating
        ? { ownerIsDefault: false as const }
        : {}),
      ...(request.reviewState === undefined
        ? {}
        : { reviewState: request.reviewState }),
      ...(isValidating ? { newerExtraction: false as const } : {}),
      // ITEM-R8, ITEM-R9: written as received, null included; no mark removed.
      ...(request.dueText === undefined ? {} : { dueText: request.dueText }),
      ...(request.dueDate === undefined ? {} : { dueDate: request.dueDate }),
      ...(request.actionStatus === undefined
        ? {}
        : { actionStatus: request.actionStatus }),
      // ITEM-R2
      touchedByHuman: true,
      lastEditedBy: editor.userId,
      lastEditedAt: editor.now,
    },
  };
}
