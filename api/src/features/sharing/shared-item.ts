import type { GrantedMeetingAccess } from '../../platform/meeting-access/meeting-access.js';

// A shared item as the repository reads it. No source turn, no transcript, no
// participant.
export type SharedItemRow = Readonly<{
  id: string;
  type: 'action' | 'decision';
  text: string;
  ownerKind: 'user' | 'external' | 'name';
  ownerName: string;
  dueText: string | null;
  // YYYY-MM-DD
  dueDate: string | null;
  actionStatus: 'open' | 'done' | 'dropped' | null;
  reviewState: 'proposed' | 'validated' | 'rejected';
  meetingId: string;
  meetingTitle: string;
  meetingStartedAt: Date;
  sharedByName: string;
  sharedAt: Date;
}>;

export type SharedItem = Readonly<{
  id: string;
  type: 'action' | 'decision';
  text: string;
  owner: Readonly<{ kind: 'user' | 'external' | 'name'; name: string }>;
  dueText: string | null;
  dueDate: string | null;
  actionStatus: 'open' | 'done' | 'dropped' | null;
  reviewState: 'proposed' | 'validated' | 'rejected';
  // startedAt is an ISO date-time.
  meeting: Readonly<{ id: string | null; title: string; startedAt: string }>;
  sharedBy: Readonly<{ name: string }> | null;
  // ISO date-time.
  sharedAt: string | null;
}>;

// SHARE-R6, SHARE-R7: meeting.id is the meeting's id only when grantedAccess
// is not null.
export function sharedItemOf(
  row: SharedItemRow,
  grantedAccess: GrantedMeetingAccess | null,
): SharedItem {
  return {
    id: row.id,
    type: row.type,
    text: row.text,
    owner: { kind: row.ownerKind, name: row.ownerName },
    dueText: row.dueText,
    dueDate: row.dueDate,
    actionStatus: row.actionStatus,
    reviewState: row.reviewState,
    meeting: {
      id: grantedAccess === null ? null : row.meetingId,
      title: row.meetingTitle,
      startedAt: row.meetingStartedAt.toISOString(),
    },
    sharedBy: { name: row.sharedByName },
    sharedAt: row.sharedAt.toISOString(),
  };
}

// The fields of an item as the repository reads them, without its share.
export type SharedItemFields = Omit<SharedItemRow, 'sharedByName' | 'sharedAt'>;

// Who shared the item with the user, and when.
export type ItemShareFacts = Readonly<{ sharedByName: string; sharedAt: Date }>;

// SHARE-R7, SHARE-R10: the one builder of a SharedItem. No source turn reaches
// it. meeting.id is the meeting's id only when grantedAccess is not null;
// sharedBy and sharedAt are null when share is null.
export function sharedItemFrom(
  _fields: SharedItemFields,
  _grantedAccess: GrantedMeetingAccess | null,
  _share: ItemShareFacts | null,
): SharedItem {
  throw new Error('not implemented');
}
