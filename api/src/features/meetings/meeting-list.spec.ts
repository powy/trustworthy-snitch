import { listedMeetingOf, type VisibleMeetingRow } from './meeting-list.js';

const user = { id: 'user-current', organization: { id: 'organization-a' } };

function rowOf(change: Partial<VisibleMeetingRow>): VisibleMeetingRow {
  return {
    id: 'meeting-1',
    title: 'Réunion de test',
    startedAt: new Date('2026-03-04T09:30:00.000Z'),
    durationMinutes: 45,
    organizationId: 'organization-a',
    organizationName: 'Atelier Test Alpha',
    ownerName: 'Odile Testeur',
    isParticipant: false,
    isShareRecipient: false,
    ...change,
  };
}

describe('listedMeetingOf', () => {
  it('MEET-R4: a participant of the same organization is a member for the reason participant', () => {
    expect(listedMeetingOf(user, rowOf({ isParticipant: true }))).toEqual({
      id: 'meeting-1',
      title: 'Réunion de test',
      startedAt: '2026-03-04T09:30:00.000Z',
      durationMinutes: 45,
      organizationName: 'Atelier Test Alpha',
      ownerName: 'Odile Testeur',
      access: 'member',
      accessReason: 'participant',
    });
  });

  it('MEET-R4: a share recipient of the same organization is a member for the reason shared', () => {
    const listed = listedMeetingOf(user, rowOf({ isShareRecipient: true }));

    expect(listed?.access).toBe('member');
    expect(listed?.accessReason).toBe('shared');
  });

  it('MEET-R4: a share recipient of another organization is outside for the reason shared', () => {
    const listed = listedMeetingOf(
      user,
      rowOf({ organizationId: 'organization-b', isShareRecipient: true }),
    );

    expect(listed?.access).toBe('outside');
    expect(listed?.accessReason).toBe('shared');
  });

  it('MEET-R4: a participant who is also a recipient gets the reason participant', () => {
    const listed = listedMeetingOf(
      user,
      rowOf({ isParticipant: true, isShareRecipient: true }),
    );

    expect(listed?.access).toBe('member');
    expect(listed?.accessReason).toBe('participant');
  });

  it('MEET-R4: a user who is neither participant nor recipient has no listed meeting', () => {
    expect(listedMeetingOf(user, rowOf({}))).toBeNull();
  });

  it('MEET-R4: startedAt is written as an ISO 8601 string', () => {
    const listed = listedMeetingOf(
      user,
      rowOf({
        isParticipant: true,
        startedAt: new Date('2026-12-01T23:05:07.000+02:00'),
      }),
    );

    expect(listed?.startedAt).toBe('2026-12-01T21:05:07.000Z');
  });
});
