import { and, asc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import {
  itemSources,
  items,
  meetingExternalParticipants,
  users,
} from '../../db/schema.js';
import type { ItemRow } from './item-response.js';

// The enum-like columns are plain text in the database: they are parsed.
const itemTypeSchema = z.enum(['action', 'decision']);
const actionStatusSchema = z.enum(['open', 'done', 'dropped']).nullable();
const reviewStateSchema = z.enum(['proposed', 'validated', 'rejected']);
const originSchema = z.enum(['machine', 'human']);

function sourceTurnsByItemId(
  sources: ReadonlyArray<Readonly<{ itemId: string; turnIndex: number }>>,
): ReadonlyMap<string, readonly number[]> {
  const turnsByItemId = new Map<string, number[]>();
  for (const source of sources) {
    const turns = turnsByItemId.get(source.itemId) ?? [];
    turnsByItemId.set(source.itemId, [...turns, source.turnIndex]);
  }
  return turnsByItemId;
}

// EXT-R18: the items of a meeting the user was already granted, oldest first,
// each with its owner, its last editor and its source turns.
export async function listMeetingItemRows(
  db: Database,
  meetingId: string,
): Promise<readonly ItemRow[]> {
  const ownerUsers = alias(users, 'owner_users');
  const editors = alias(users, 'editors');
  const rows = await db
    .select({
      id: items.id,
      type: items.type,
      text: items.text,
      ownerUserId: items.ownerUserId,
      ownerUserName: ownerUsers.name,
      ownerExternalParticipantId: items.ownerExternalParticipantId,
      ownerExternalParticipantName: meetingExternalParticipants.name,
      ownerName: items.ownerName,
      ownerIsDefault: items.ownerIsDefault,
      dueText: items.dueText,
      dueDate: items.dueDate,
      actionStatus: items.actionStatus,
      reviewState: items.reviewState,
      origin: items.origin,
      newerExtraction: items.newerExtraction,
      lastEditedByName: editors.name,
      lastEditedAt: items.lastEditedAt,
    })
    .from(items)
    .leftJoin(
      ownerUsers,
      and(
        eq(ownerUsers.organizationId, items.organizationId),
        eq(ownerUsers.id, items.ownerUserId),
      ),
    )
    .leftJoin(
      meetingExternalParticipants,
      and(
        eq(meetingExternalParticipants.organizationId, items.organizationId),
        eq(meetingExternalParticipants.id, items.ownerExternalParticipantId),
      ),
    )
    .leftJoin(
      editors,
      and(
        eq(editors.organizationId, items.organizationId),
        eq(editors.id, items.lastEditedBy),
      ),
    )
    .where(eq(items.meetingId, meetingId))
    .orderBy(asc(items.createdAt), asc(items.id));
  const sources = await db
    .select({ itemId: itemSources.itemId, turnIndex: itemSources.turnIndex })
    .from(itemSources)
    .where(eq(itemSources.meetingId, meetingId))
    .orderBy(asc(itemSources.turnIndex));
  const turnsByItemId = sourceTurnsByItemId(sources);
  return rows.map((row) => ({
    ...row,
    type: itemTypeSchema.parse(row.type),
    actionStatus: actionStatusSchema.parse(row.actionStatus),
    reviewState: reviewStateSchema.parse(row.reviewState),
    origin: originSchema.parse(row.origin),
    sourceTurns: turnsByItemId.get(row.id) ?? [],
  }));
}
