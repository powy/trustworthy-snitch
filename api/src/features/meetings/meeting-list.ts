import type { MeetingAccessUser } from '../../platform/meeting-access/meeting-access.js';

export type VisibleMeetingRow = Readonly<{
  id: string;
  title: string;
  startedAt: Date;
  durationMinutes: number;
  organizationId: string;
  organizationName: string;
  ownerName: string;
  isParticipant: boolean;
  isShareRecipient: boolean;
}>;

export type ListedMeeting = Readonly<{
  id: string;
  title: string;
  startedAt: string;
  durationMinutes: number;
  organizationName: string;
  ownerName: string;
  access: 'member' | 'outside';
  accessReason: 'participant' | 'shared';
}>;

// MEET-R4: null when the user has no access to the meeting.
export function listedMeetingOf(
  _user: MeetingAccessUser,
  _row: VisibleMeetingRow,
): ListedMeeting | null {
  throw new Error('not implemented');
}
