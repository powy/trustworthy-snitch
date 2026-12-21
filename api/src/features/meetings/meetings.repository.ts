import { and, desc, eq, isNotNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Database } from '../../core/database/database.js';
import {
  meetingParticipants,
  meetingShares,
  meetings,
  organizations,
  users,
} from '../../db/schema.js';
import type { VisibleMeetingRow } from './meeting-list.js';

// MEET-R3: the meetings of which the user is a participant or a share
// recipient, filtered in the query, most recent first. The two joins are on
// the primary keys, so each meeting comes at most once.
// The `where` is a second copy of the rule of meetingAccess
// (platform/meeting-access): a change of the rule is made in both places.
export async function listMeetingRowsVisibleTo(
  db: Database,
  userId: string,
): Promise<readonly VisibleMeetingRow[]> {
  const owners = alias(users, 'owners');
  return db
    .select({
      id: meetings.id,
      title: meetings.title,
      startedAt: meetings.startedAt,
      durationMinutes: meetings.durationMinutes,
      organizationId: meetings.organizationId,
      organizationName: organizations.name,
      ownerName: owners.name,
      isParticipant: sql<boolean>`${meetingParticipants.userId} is not null`,
      isShareRecipient: sql<boolean>`${meetingShares.userId} is not null`,
    })
    .from(meetings)
    .innerJoin(organizations, eq(organizations.id, meetings.organizationId))
    .innerJoin(
      owners,
      and(
        eq(owners.organizationId, meetings.organizationId),
        eq(owners.id, meetings.ownerId),
      ),
    )
    .leftJoin(
      meetingParticipants,
      and(
        eq(meetingParticipants.meetingId, meetings.id),
        eq(meetingParticipants.userId, userId),
      ),
    )
    .leftJoin(
      meetingShares,
      and(
        eq(meetingShares.meetingId, meetings.id),
        eq(meetingShares.userId, userId),
      ),
    )
    .where(
      or(
        isNotNull(meetingParticipants.userId),
        isNotNull(meetingShares.userId),
      ),
    )
    .orderBy(desc(meetings.startedAt), desc(meetings.id));
}
