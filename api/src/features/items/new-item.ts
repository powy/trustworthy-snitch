import type {
  ActionStatus,
  OwnerCandidates,
  OwnerColumns,
  OwnerRequest,
} from './item-patch.js';

export type NewItemRequest = Readonly<{
  type: 'action' | 'decision';
  // Trimmed 1..2000 (the body schema).
  text: string;
  // Parsed (parseOwnerRequest).
  owner: OwnerRequest;
  // Validated by the body schema, like the PATCH.
  dueText?: string | null;
  dueDate?: string | null;
  // Integers >= 0, no duplicate, at most 100 (the body schema); [] when absent.
  sourceTurns: readonly number[];
}>;

export type NewItem = Readonly<{
  type: 'action' | 'decision';
  text: string;
  owner: OwnerColumns;
  ownerIsDefault: false;
  dueText: string | null;
  dueDate: string | null;
  // 'open' for an action, null for a decision.
  actionStatus: ActionStatus | null;
  reviewState: 'validated';
  origin: 'human';
  touchedByHuman: true;
  newerExtraction: false;
  lastEditedBy: string;
  lastEditedAt: Date;
  // Ascending.
  sourceTurns: readonly number[];
}>;

export type NewItemPlan =
  | Readonly<{ kind: 'item'; item: NewItem }>
  | Readonly<{ kind: 'not_an_action' }>
  | Readonly<{ kind: 'invalid_owner' }>
  | Readonly<{ kind: 'invalid_source_turn' }>;

// ITEM-R10 (and R4, R8): from the request to the item to insert, or an error.
// existingTurnIndexes: the requested indexes that exist in the meeting's
// transcript (loaded by the repository).
export function planNewItem(
  _request: NewItemRequest,
  _ownerCandidates: OwnerCandidates,
  _existingTurnIndexes: ReadonlySet<number>,
  _creator: Readonly<{ userId: string; now: Date }>,
): NewItemPlan {
  throw new Error('not implemented');
}
