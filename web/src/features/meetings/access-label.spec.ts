import { describe, expect, it } from 'vitest';
import { messages } from '@/messages/fr';
import { accessLabelOf } from './access-label.ts';

describe('accessLabelOf', () => {
  it('MEET-R15: a participant is told they took part', () => {
    expect(
      accessLabelOf({
        access: 'member',
        accessReason: 'participant',
        organizationName: 'Organisation Test Alpha',
      }),
    ).toBe(messages.meetings.reasonParticipant);
  });

  it('MEET-R15: a member who is a recipient is told the meeting was shared', () => {
    expect(
      accessLabelOf({
        access: 'member',
        accessReason: 'shared',
        organizationName: 'Organisation Test Alpha',
      }),
    ).toBe(messages.meetings.reasonShared);
  });

  it('MEET-R17: a recipient outside the organization is told which organization shared it', () => {
    expect(
      accessLabelOf({
        access: 'outside',
        accessReason: 'shared',
        organizationName: 'Organisation Test Alpha',
      }),
    ).toBe(messages.meetings.reasonSharedOutside('Organisation Test Alpha'));
  });
});
