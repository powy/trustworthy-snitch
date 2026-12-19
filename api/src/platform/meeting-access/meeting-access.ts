export type MeetingAccess = 'member' | 'outside' | 'none';

export type MeetingAccessUser = Readonly<{
  id: string;
  organization: Readonly<{ id: string }>;
}>;

export type MeetingAccessMeeting = Readonly<{ organizationId: string }>;

export type MeetingAccessPerson = Readonly<{ userId: string }>;

// MEET-R12: the one rule that decides who sees a meeting.
export function meetingAccess(
  _user: MeetingAccessUser,
  _meeting: MeetingAccessMeeting,
  _participants: readonly MeetingAccessPerson[],
  _shares: readonly MeetingAccessPerson[],
): MeetingAccess {
  throw new Error('not implemented');
}
