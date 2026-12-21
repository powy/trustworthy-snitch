import { meetingAccess, type MeetingAccess } from './meeting-access.js';

const MEETING_ORGANIZATION_ID = 'organization-meeting';
const OTHER_ORGANIZATION_ID = 'organization-other';
const USER_ID = 'user-current';

const meeting = { organizationId: MEETING_ORGANIZATION_ID };
const currentPerson = { userId: USER_ID };
const otherPerson = { userId: 'user-someone-else' };

function userOf(organizationId: string, extra: Record<string, unknown> = {}) {
  return { id: USER_ID, organization: { id: organizationId }, ...extra };
}

type Combination = Readonly<{
  organizationId: string;
  isParticipant: boolean;
  isRecipient: boolean;
  expected: MeetingAccess;
}>;

const combinations: readonly Combination[] = [
  {
    organizationId: MEETING_ORGANIZATION_ID,
    isParticipant: true,
    isRecipient: true,
    expected: 'member',
  },
  {
    organizationId: MEETING_ORGANIZATION_ID,
    isParticipant: true,
    isRecipient: false,
    expected: 'member',
  },
  {
    organizationId: MEETING_ORGANIZATION_ID,
    isParticipant: false,
    isRecipient: true,
    expected: 'member',
  },
  {
    organizationId: MEETING_ORGANIZATION_ID,
    isParticipant: false,
    isRecipient: false,
    expected: 'none',
  },
  {
    organizationId: OTHER_ORGANIZATION_ID,
    isParticipant: true,
    isRecipient: true,
    expected: 'outside',
  },
  {
    organizationId: OTHER_ORGANIZATION_ID,
    isParticipant: true,
    isRecipient: false,
    expected: 'none',
  },
  {
    organizationId: OTHER_ORGANIZATION_ID,
    isParticipant: false,
    isRecipient: true,
    expected: 'outside',
  },
  {
    organizationId: OTHER_ORGANIZATION_ID,
    isParticipant: false,
    isRecipient: false,
    expected: 'none',
  },
];

describe('meetingAccess', () => {
  it.each(combinations)(
    'MEET-R12: every combination of organization, participation and share: organization $organizationId, participant $isParticipant, recipient $isRecipient gives $expected',
    ({ organizationId, isParticipant, isRecipient, expected }) => {
      const participants = isParticipant ? [otherPerson, currentPerson] : [];
      const shares = isRecipient ? [currentPerson, otherPerson] : [];

      expect(
        meetingAccess(userOf(organizationId), meeting, participants, shares),
      ).toBe(expected);
    },
  );

  it('MEET-R12: the role gives no access', () => {
    const admin = userOf(MEETING_ORGANIZATION_ID, { role: 'admin' });

    expect(meetingAccess(admin, meeting, [otherPerson], [otherPerson])).toBe(
      'none',
    );
    expect(meetingAccess(admin, meeting, [], [])).toBe('none');
  });

  it('MEET-R12: only the user own entries count', () => {
    const lists = [
      otherPerson,
      { userId: 'user-third' },
      { userId: 'user-fourth' },
    ];

    expect(
      meetingAccess(userOf(MEETING_ORGANIZATION_ID), meeting, lists, lists),
    ).toBe('none');
    expect(
      meetingAccess(userOf(OTHER_ORGANIZATION_ID), meeting, lists, lists),
    ).toBe('none');
  });
});
