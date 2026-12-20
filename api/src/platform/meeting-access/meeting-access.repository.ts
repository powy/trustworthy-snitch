import { eq, inArray } from 'drizzle-orm';
import type { Database } from '../../core/database/database.js';
import {
  meetingParticipants,
  meetingShares,
  meetings,
} from '../../db/schema.js';
import type { MeetingAccessFacts } from './meeting-access.js';

// Null when no such meeting exists. Loads every participant and every share
// recipient of the meeting, so the one rule decides.
export async function findMeetingAccessFacts(
  db: Database,
  meetingId: string,
): Promise<MeetingAccessFacts | null> {
  const [meeting] = await db
    .select({ organizationId: meetings.organizationId })
    .from(meetings)
    .where(eq(meetings.id, meetingId));
  if (meeting === undefined) {
    return null;
  }
  const participants = await db
    .select({ userId: meetingParticipants.userId })
    .from(meetingParticipants)
    .where(eq(meetingParticipants.meetingId, meetingId));
  const shares = await db
    .select({ userId: meetingShares.userId })
    .from(meetingShares)
    .where(eq(meetingShares.meetingId, meetingId));
  return { meeting, participants, shares };
}

// The facts of several meetings, for a route that decides the access to each
// of them with grantedMeetingAccessOf. A meeting that does not exist is absent
// from the map. No query when the list is empty.
export async function findMeetingAccessFactsOfMeetings(
  db: Database,
  meetingIds: readonly string[],
): Promise<ReadonlyMap<string, MeetingAccessFacts>> {
  if (meetingIds.length === 0) {
    return new Map();
  }
  const ids = [...meetingIds];
  const foundMeetings = await db
    .select({ id: meetings.id, organizationId: meetings.organizationId })
    .from(meetings)
    .where(inArray(meetings.id, ids));
  const participants = await db
    .select({
      meetingId: meetingParticipants.meetingId,
      userId: meetingParticipants.userId,
    })
    .from(meetingParticipants)
    .where(inArray(meetingParticipants.meetingId, ids));
  const shares = await db
    .select({
      meetingId: meetingShares.meetingId,
      userId: meetingShares.userId,
    })
    .from(meetingShares)
    .where(inArray(meetingShares.meetingId, ids));
  return new Map(
    foundMeetings.map((meeting) => [
      meeting.id,
      {
        meeting: { organizationId: meeting.organizationId },
        participants: participants.filter(
          (participant) => participant.meetingId === meeting.id,
        ),
        shares: shares.filter((share) => share.meetingId === meeting.id),
      },
    ]),
  );
}
