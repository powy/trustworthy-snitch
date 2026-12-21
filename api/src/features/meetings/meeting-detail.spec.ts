import { meetingDetailOf, type MeetingDetailRows } from './meeting-detail.js';

const MEETING_ORGANIZATION_ID = 'organization-meeting';

const rows: MeetingDetailRows = {
  meeting: {
    id: 'meeting-1',
    title: 'Réunion de test',
    startedAt: new Date('2026-03-10T14:00:00+01:00'),
    durationMinutes: 35,
    languages: ['fr', 'en'],
    source: 'import',
    organizationId: MEETING_ORGANIZATION_ID,
    organizationName: 'Organisation Test Alpha',
    owner: { id: 'user-owner', name: 'Hugo Testeur' },
  },
  participants: [
    { id: 'user-1', name: 'Ada Testeur', title: 'Directrice' },
    { id: 'user-2', name: 'Bob Testeur', title: null },
  ],
  externalParticipants: [
    {
      id: 'external-1',
      name: 'Zoé Externe',
      company: 'Société Test',
      title: null,
    },
    { id: 'external-2', name: 'Albert Externe', company: null, title: null },
  ],
  shares: [
    {
      userId: 'user-3',
      name: 'Cleo Testeur',
      organizationId: MEETING_ORGANIZATION_ID,
    },
    {
      userId: 'user-4',
      name: 'Dan Testeur',
      organizationId: 'organization-other',
    },
  ],
};

describe('meetingDetailOf', () => {
  it('MEET-R6: a member gets the shares, each saying whether its recipient is outside the organization', () => {
    const detail = meetingDetailOf(
      { access: 'member', accessReason: 'participant' },
      rows,
    );

    expect(detail.shares).toEqual([
      { userId: 'user-3', name: 'Cleo Testeur', outsideOrganization: false },
      { userId: 'user-4', name: 'Dan Testeur', outsideOrganization: true },
    ]);
  });

  it('MEET-R7: an outside user gets no shares key at all', () => {
    const detail = meetingDetailOf(
      { access: 'outside', accessReason: 'shared' },
      rows,
    );

    expect('shares' in detail).toBe(false);
  });

  it('MEET-R6: the start is an ISO text and the access and reason are copied', () => {
    const detail = meetingDetailOf(
      { access: 'member', accessReason: 'shared' },
      rows,
    );

    expect(detail).toMatchObject({
      id: 'meeting-1',
      title: 'Réunion de test',
      startedAt: '2026-03-10T13:00:00.000Z',
      durationMinutes: 35,
      languages: ['fr', 'en'],
      source: 'import',
      organizationName: 'Organisation Test Alpha',
      owner: { id: 'user-owner', name: 'Hugo Testeur' },
      access: 'member',
      accessReason: 'shared',
    });
  });

  it('MEET-R6, MEET-R7: participants and external participants are copied in the order received, for both accesses', () => {
    for (const granted of [
      { access: 'member', accessReason: 'participant' },
      { access: 'outside', accessReason: 'shared' },
    ] as const) {
      const detail = meetingDetailOf(granted, rows);

      expect(detail.participants).toEqual(rows.participants);
      expect(detail.externalParticipants).toEqual(rows.externalParticipants);
    }
  });

  it('MEET-R6, MEET-R7: a column the rows carry beyond the listed fields does not reach the detail', () => {
    const [participant] = rows.participants;
    const [externalParticipant] = rows.externalParticipants;
    if (participant === undefined || externalParticipant === undefined) {
      throw new Error('The fixture has no participant.');
    }
    const widerRows = {
      ...rows,
      meeting: {
        ...rows.meeting,
        owner: { ...rows.meeting.owner, email: 'owner@example.test' },
      },
      participants: [{ ...participant, email: 'participant@example.test' }],
      externalParticipants: [
        { ...externalParticipant, email: 'external@example.test' },
      ],
    };

    const detail = meetingDetailOf(
      { access: 'outside', accessReason: 'shared' },
      widerRows,
    );

    expect(JSON.stringify(detail)).not.toContain('example.test');
  });
});
