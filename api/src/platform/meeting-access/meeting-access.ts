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

export type MeetingAccessFacts = Readonly<{
  meeting: MeetingAccessMeeting;
  participants: readonly MeetingAccessPerson[];
  shares: readonly MeetingAccessPerson[];
}>;

export type GrantedMeetingAccess = Readonly<{
  access: 'member' | 'outside';
  // participant when the user is a participant, else shared.
  accessReason: 'participant' | 'shared';
}>;

// EXT-R1, EXT-R17, EXT-R18: null unless grantedMeetingAccessOf gives the
// access 'member'. A user outside the organization and a user without access
// get the same answer.
export function grantedMemberAccessOf(
  user: MeetingAccessUser,
  facts: MeetingAccessFacts | null,
): GrantedMeetingAccess | null {
  const granted = grantedMeetingAccessOf(user, facts);
  return granted?.access === 'member' ? granted : null;
}

// MEET-R5, MEET-R12: null when the meeting is unknown (facts is null) or when
// meetingAccess answers 'none'. The access comes from meetingAccess only.
export function grantedMeetingAccessOf(
  user: MeetingAccessUser,
  facts: MeetingAccessFacts | null,
): GrantedMeetingAccess | null {
  if (facts === null) {
    return null;
  }
  const access = meetingAccess(
    user,
    facts.meeting,
    facts.participants,
    facts.shares,
  );
  if (access === 'none') {
    return null;
  }
  const isParticipant = facts.participants.some(
    (participant) => participant.userId === user.id,
  );
  return { access, accessReason: isParticipant ? 'participant' : 'shared' };
}
