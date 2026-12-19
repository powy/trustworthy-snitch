// A relative import: the browser journeys load this file without the "@/" alias.
import { messages } from '../../messages/fr.ts';

export type AccessLabelMeeting = Readonly<{
  access: 'member' | 'outside';
  accessReason: 'participant' | 'shared';
  organizationName: string;
}>;

// MEET-R15, MEET-R17: why the user sees this meeting.
export function accessLabelOf(meeting: AccessLabelMeeting): string {
  if (meeting.access === 'outside') {
    return messages.meetings.reasonSharedOutside(meeting.organizationName);
  }
  return meeting.accessReason === 'participant'
    ? messages.meetings.reasonParticipant
    : messages.meetings.reasonShared;
}
