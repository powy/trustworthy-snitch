import {
  grantedMeetingAccessOf,
  grantedMemberAccessOf,
  type MeetingAccessFacts,
} from './meeting-access.js';

const MEETING_ORGANIZATION_ID = 'organization-meeting';
const OTHER_ORGANIZATION_ID = 'organization-other';
const USER_ID = 'user-current';

function userOf(organizationId: string) {
  return { id: USER_ID, organization: { id: organizationId } };
}

function factsOf(
  participantIds: readonly string[],
  recipientIds: readonly string[],
): MeetingAccessFacts {
  return {
    meeting: { organizationId: MEETING_ORGANIZATION_ID },
    participants: participantIds.map((userId) => ({ userId })),
    shares: recipientIds.map((userId) => ({ userId })),
  };
}

describe('grantedMeetingAccessOf', () => {
  it('MEET-R12: unknown facts (an unknown meeting) grant nothing', () => {
    expect(
      grantedMeetingAccessOf(userOf(MEETING_ORGANIZATION_ID), null),
    ).toBeNull();
  });

  it('MEET-R12: a participant of the organization is a member by participation', () => {
    expect(
      grantedMeetingAccessOf(
        userOf(MEETING_ORGANIZATION_ID),
        factsOf([USER_ID, 'user-other'], []),
      ),
    ).toEqual({ access: 'member', accessReason: 'participant' });
  });

  it('MEET-R12: a share recipient of the organization is a member by sharing', () => {
    expect(
      grantedMeetingAccessOf(
        userOf(MEETING_ORGANIZATION_ID),
        factsOf(['user-other'], [USER_ID]),
      ),
    ).toEqual({ access: 'member', accessReason: 'shared' });
  });

  it('MEET-R12: a user who is participant and recipient has the participant reason', () => {
    expect(
      grantedMeetingAccessOf(
        userOf(MEETING_ORGANIZATION_ID),
        factsOf([USER_ID], [USER_ID]),
      ),
    ).toEqual({ access: 'member', accessReason: 'participant' });
  });

  it('MEET-R12: a recipient of another organization is outside, by sharing', () => {
    expect(
      grantedMeetingAccessOf(
        userOf(OTHER_ORGANIZATION_ID),
        factsOf([], [USER_ID]),
      ),
    ).toEqual({ access: 'outside', accessReason: 'shared' });
  });

  it('MEET-R9: a user of the organization who is in neither list gets nothing', () => {
    expect(
      grantedMeetingAccessOf(
        userOf(MEETING_ORGANIZATION_ID),
        factsOf(['user-other'], ['user-another']),
      ),
    ).toBeNull();
  });

  it('MEET-R10: a user of another organization without a share gets nothing, even listed as a participant', () => {
    expect(
      grantedMeetingAccessOf(
        userOf(OTHER_ORGANIZATION_ID),
        factsOf([USER_ID], []),
      ),
    ).toBeNull();
  });
});

describe('grantedMemberAccessOf', () => {
  it('EXT-R1: a participant is granted as a member by participation', () => {
    expect(
      grantedMemberAccessOf(
        userOf(MEETING_ORGANIZATION_ID),
        factsOf([USER_ID], []),
      ),
    ).toEqual({ access: 'member', accessReason: 'participant' });
  });

  it('EXT-R1: a share recipient of the organization is granted as a member by sharing', () => {
    expect(
      grantedMemberAccessOf(
        userOf(MEETING_ORGANIZATION_ID),
        factsOf(['user-other'], [USER_ID]),
      ),
    ).toEqual({ access: 'member', accessReason: 'shared' });
  });

  it('EXT-R1: a recipient of another organization (outside) is not granted', () => {
    expect(
      grantedMemberAccessOf(
        userOf(OTHER_ORGANIZATION_ID),
        factsOf([], [USER_ID]),
      ),
    ).toBeNull();
  });

  it('EXT-R1: a user with no access, and an unknown meeting, are not granted', () => {
    expect(
      grantedMemberAccessOf(
        userOf(MEETING_ORGANIZATION_ID),
        factsOf(['user-other'], []),
      ),
    ).toBeNull();
    expect(
      grantedMemberAccessOf(userOf(MEETING_ORGANIZATION_ID), null),
    ).toBeNull();
  });
});
