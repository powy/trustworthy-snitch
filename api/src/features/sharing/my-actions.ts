import type { GrantedMeetingAccess } from '../../platform/meeting-access/meeting-access.js';
import {
  sharedItemFrom,
  type ItemShareFacts,
  type SharedItem,
  type SharedItemFields,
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
  candidates: readonly MyActionCandidate[],
): SharedItem[] {
  return candidates
    .flatMap(({ row, grantedAccess }) => {
      if (grantedAccess !== null) {
        return [{ row, item: sharedItemFrom(row, grantedAccess, null) }];
      }
      if (row.share !== null) {
        return [{ row, item: sharedItemFrom(row, grantedAccess, row.share) }];
      }
      return [];
    })
    .sort((left, right) => compareMyActionRows(left.row, right.row))
    .map(({ item }) => item);
}

function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

function compareMyActionRows(left: MyActionRow, right: MyActionRow): number {
  if (left.dueDate !== right.dueDate) {
    if (left.dueDate === null) {
      return 1;
    }
    if (right.dueDate === null) {
      return -1;
    }
    return compareText(left.dueDate, right.dueDate);
  }
  const startedAtDifference =
    left.meetingStartedAt.getTime() - right.meetingStartedAt.getTime();
  if (startedAtDifference !== 0) {
    return startedAtDifference;
  }
  return compareText(left.id, right.id);
}
