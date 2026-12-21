export type MeetingAccess = 'member' | 'outside' | 'none';

export type MeetingAccessUser = Readonly<{
  id: string;
  organization: Readonly<{ id: string }>;
}>;

export type MeetingAccessMeeting = Readonly<{ organizationId: string }>;

export type MeetingAccessPerson = Readonly<{ userId: string }>;

// MEET-R12: the one rule that decides who sees a meeting.
// The role of the user never matters (MEET-D2).
// The list of meetings filters first in SQL with the same rule (the `where`
// of listMeetingRowsVisibleTo in features/meetings/meetings.repository.ts):
// a change of the rule is made in both places, or the list and the pages
// that open one meeting disagree.
export function meetingAccess(
  user: MeetingAccessUser,
  meeting: MeetingAccessMeeting,
  participants: readonly MeetingAccessPerson[],
  shares: readonly MeetingAccessPerson[],
): MeetingAccess {
  const isShareRecipient = shares.some((share) => share.userId === user.id);
  if (user.organization.id !== meeting.organizationId) {
    return isShareRecipient ? 'outside' : 'none';
  }
  const isParticipant = participants.some(
    (participant) => participant.userId === user.id,
  );
  return isParticipant || isShareRecipient ? 'member' : 'none';
}
