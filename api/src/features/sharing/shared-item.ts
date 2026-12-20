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
  const { sharedByName, sharedAt, ...fields } = row;
  return sharedItemFrom(fields, grantedAccess, { sharedByName, sharedAt });
}

// The fields of an item as the repository reads them, without its share.
export type SharedItemFields = Omit<SharedItemRow, 'sharedByName' | 'sharedAt'>;

// Who shared the item with the user, and when.
export type ItemShareFacts = Readonly<{ sharedByName: string; sharedAt: Date }>;

// SHARE-R7, SHARE-R10: the one builder of a SharedItem. No source turn reaches
// it. meeting.id is the meeting's id only when grantedAccess is not null;
// sharedBy and sharedAt are null when share is null.
export function sharedItemFrom(
  fields: SharedItemFields,
  grantedAccess: GrantedMeetingAccess | null,
  share: ItemShareFacts | null,
): SharedItem {
  return {
    id: fields.id,
    type: fields.type,
    text: fields.text,
    owner: { kind: fields.ownerKind, name: fields.ownerName },
    dueText: fields.dueText,
    dueDate: fields.dueDate,
    actionStatus: fields.actionStatus,
    reviewState: fields.reviewState,
    meeting: {
      id: grantedAccess === null ? null : fields.meetingId,
      title: fields.meetingTitle,
      startedAt: fields.meetingStartedAt.toISOString(),
    },
    sharedBy: share === null ? null : { name: share.sharedByName },
    sharedAt: share === null ? null : share.sharedAt.toISOString(),
  };
}
