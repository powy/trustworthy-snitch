import { and, asc, desc, eq, isNotNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import {
  meetingExternalParticipants,
  meetingParticipants,
  meetingShares,
  meetings,
  organizations,
  transcriptTurns,
  users,
} from '../../db/schema.js';
import type { MeetingDetailRows } from './meeting-detail.js';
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

const meetingSourceSchema = z.enum(['assistant', 'import']);

// MEET-R6, MEET-R7: everything the meeting page shows, for a meeting the user
// was already granted. Lists are ordered by name, then identifier. Null when
// the meeting does not exist.
export async function findMeetingDetailRows(
  db: Database,
  meetingId: string,
): Promise<MeetingDetailRows | null> {
  const owners = alias(users, 'owners');
  const [meeting] = await db
    .select({
      id: meetings.id,
      title: meetings.title,
      startedAt: meetings.startedAt,
      durationMinutes: meetings.durationMinutes,
      languages: meetings.languages,
      source: meetings.source,
      organizationId: meetings.organizationId,
      organizationName: organizations.name,
      ownerId: owners.id,
      ownerName: owners.name,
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
    .where(eq(meetings.id, meetingId));
  if (meeting === undefined) {
    return null;
  }
  const participants = await db
    .select({ id: users.id, name: users.name, title: users.title })
    .from(meetingParticipants)
    .innerJoin(
      users,
      and(
        eq(users.organizationId, meetingParticipants.organizationId),
        eq(users.id, meetingParticipants.userId),
      ),
    )
    .where(eq(meetingParticipants.meetingId, meetingId))
    .orderBy(asc(users.name), asc(users.id));
  const externalParticipants = await db
    .select({
      id: meetingExternalParticipants.id,
      name: meetingExternalParticipants.name,
      company: meetingExternalParticipants.company,
      title: meetingExternalParticipants.title,
    })
    .from(meetingExternalParticipants)
    .where(eq(meetingExternalParticipants.meetingId, meetingId))
    .orderBy(
      asc(meetingExternalParticipants.name),
      asc(meetingExternalParticipants.id),
    );
  const shares = await db
    .select({
      userId: users.id,
      name: users.name,
      organizationId: users.organizationId,
    })
    .from(meetingShares)
    .innerJoin(users, eq(users.id, meetingShares.userId))
    .where(eq(meetingShares.meetingId, meetingId))
    .orderBy(asc(users.name), asc(users.id));
  return {
    meeting: {
      id: meeting.id,
      title: meeting.title,
      startedAt: meeting.startedAt,
      durationMinutes: meeting.durationMinutes,
      languages: meeting.languages,
      source: meetingSourceSchema.parse(meeting.source),
      organizationId: meeting.organizationId,
      organizationName: meeting.organizationName,
      owner: { id: meeting.ownerId, name: meeting.ownerName },
    },
    participants,
    externalParticipants,
    shares,
  };
}

export type TranscriptTurn = Readonly<{
  index: number;
  speaker: string;
  startSeconds: number;
  endSeconds: number;
  text: string;
}>;

// MEET-R8: the turns of a meeting the user was already granted, in order.
export async function listTranscriptTurns(
  db: Database,
  meetingId: string,
): Promise<readonly TranscriptTurn[]> {
  return db
    .select({
      index: transcriptTurns.turnIndex,
      speaker: transcriptTurns.speaker,
      startSeconds: transcriptTurns.startSeconds,
      endSeconds: transcriptTurns.endSeconds,
      text: transcriptTurns.text,
    })
    .from(transcriptTurns)
    .where(eq(transcriptTurns.meetingId, meetingId))
    .orderBy(asc(transcriptTurns.turnIndex));
}

// MEET-R13: the owner of a meeting the user was already granted. Null when the
// meeting does not exist.
export async function findMeetingOwnerId(
  db: Database,
  meetingId: string,
): Promise<string | null> {
  const [meeting] = await db
    .select({ ownerId: meetings.ownerId })
    .from(meetings)
    .where(eq(meetings.id, meetingId));
  return meeting === undefined ? null : meeting.ownerId;
}

// MEET-R13: one conditional delete, so the answer tells whether the share
// existed. True when a row was deleted.
export async function deleteMeetingShare(
  db: Database,
  meetingId: string,
  userId: string,
): Promise<boolean> {
  const deletedRows = await db
    .delete(meetingShares)
    .where(
      and(
        eq(meetingShares.meetingId, meetingId),
        eq(meetingShares.userId, userId),
      ),
    )
    .returning({ userId: meetingShares.userId });
  return deletedRows.length > 0;
}
