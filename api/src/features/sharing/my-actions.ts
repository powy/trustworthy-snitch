import type { GrantedMeetingAccess } from '../../platform/meeting-access/meeting-access.js';
import type {
  ItemShareFacts,
  SharedItem,
  SharedItemFields,
} from './shared-item.js';

// An open, not rejected action owned by the current user, with its share to
// the user when there is one.
export type MyActionRow = SharedItemFields &
  Readonly<{ share: ItemShareFacts | null }>;

export type MyActionCandidate = Readonly<{
  row: MyActionRow;
  // What grantedMeetingAccessOf answers for the user and the row's meeting.
  grantedAccess: GrantedMeetingAccess | null;
}>;

// SHARE-R10, SHARE-R11: keeps the actions whose meeting the user has member
// access to (sharedBy and sharedAt null: the action comes from one of the
// user's meetings, even when it was also shared with them), and the actions
// shared with the user without member access (sharedBy and sharedAt set,
// meeting.id per grantedAccess). Drops the others. Sorted soonest dueDate
// first, those without a date last; ties by meeting.startedAt ascending, then
// item id ascending.
export function myActionsOf(
  _candidates: readonly MyActionCandidate[],
): SharedItem[] {
  throw new Error('not implemented');
}
