import {
  meetingAccess,
  type MeetingAccessUser,
} from '../../platform/meeting-access/meeting-access.js';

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

// MEET-R4: null when the user has no access to the meeting. The access comes
// from meetingAccess (MEET-R12); a participant who is also a recipient is
// listed as a participant.
export function listedMeetingOf(
  user: MeetingAccessUser,
  row: VisibleMeetingRow,
): ListedMeeting | null {
  const ownEntry = [{ userId: user.id }];
  const access = meetingAccess(
    user,
    { organizationId: row.organizationId },
    row.isParticipant ? ownEntry : [],
    row.isShareRecipient ? ownEntry : [],
  );
  if (access === 'none') {
    return null;
  }
  return {
    id: row.id,
    title: row.title,
    startedAt: row.startedAt.toISOString(),
    durationMinutes: row.durationMinutes,
    organizationName: row.organizationName,
    ownerName: row.ownerName,
    access,
    accessReason: row.isParticipant ? 'participant' : 'shared',
  };
}
