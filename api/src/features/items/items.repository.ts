import { and, asc, eq, inArray, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import {
  itemSources,
  items,
  meetingExternalParticipants,
  transcriptTurns,
  users,
} from '../../db/schema.js';
import type {
  ItemChanges,
  OwnerCandidates,
  OwnerRequest,
} from './item-patch.js';
import type { ItemRow } from './item-response.js';
import type { NewItem } from './new-item.js';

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

// The items matching a condition, each with its owner, its last editor and
// its source turns, oldest first.
async function readItemRows(
  db: Database,
  itemsCondition: SQL,
  sourcesCondition: SQL,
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
    .where(itemsCondition)
    .orderBy(asc(items.createdAt), asc(items.id));
  const sources = await db
    .select({ itemId: itemSources.itemId, turnIndex: itemSources.turnIndex })
    .from(itemSources)
    .where(sourcesCondition)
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

// EXT-R18: the items of a meeting the user was already granted, oldest first,
// each with its owner, its last editor and its source turns.
export function listMeetingItemRows(
  db: Database,
  meetingId: string,
): Promise<readonly ItemRow[]> {
  return readItemRows(
    db,
    eq(items.meetingId, meetingId),
    eq(itemSources.meetingId, meetingId),
  );
}

// ITEM-R1: one item as the list shows it, null when there is none.
export async function findItemRow(
  db: Database,
  itemId: string,
): Promise<ItemRow | null> {
  const rows = await readItemRows(
    db,
    eq(items.id, itemId),
    eq(itemSources.itemId, itemId),
  );
  return rows[0] ?? null;
}

export type ItemForPatch = Readonly<{
  id: string;
  organizationId: string;
  meetingId: string;
  type: 'action' | 'decision';
  ownerIsDefault: boolean;
  newerExtraction: boolean;
}>;

// ITEM-R1: the facts the route needs before it can check the access to the
// item's meeting, null when there is no such item.
export async function findItemForPatch(
  db: Database,
  itemId: string,
): Promise<ItemForPatch | null> {
  const [row] = await db
    .select({
      id: items.id,
      organizationId: items.organizationId,
      meetingId: items.meetingId,
      type: items.type,
      ownerIsDefault: items.ownerIsDefault,
      newerExtraction: items.newerExtraction,
    })
    .from(items)
    .where(eq(items.id, itemId));
  return row === undefined
    ? null
    : { ...row, type: itemTypeSchema.parse(row.type) };
}

// ITEM-R4: the requested owner's id when it exists: a user of the item's
// organization, an external participant of the item's meeting.
export async function findOwnerCandidates(
  db: Database,
  item: Pick<ItemForPatch, 'organizationId' | 'meetingId'>,
  owner: OwnerRequest,
): Promise<OwnerCandidates> {
  if ('userId' in owner) {
    const found = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.organizationId, item.organizationId),
          eq(users.id, owner.userId),
        ),
      );
    return {
      userIds: new Set(found.map((user) => user.id)),
      externalParticipantIds: new Set(),
    };
  }
  if ('externalParticipantId' in owner) {
    const found = await db
      .select({ id: meetingExternalParticipants.id })
      .from(meetingExternalParticipants)
      .where(
        and(
          eq(meetingExternalParticipants.organizationId, item.organizationId),
          eq(meetingExternalParticipants.meetingId, item.meetingId),
          eq(meetingExternalParticipants.id, owner.externalParticipantId),
        ),
      );
    return {
      userIds: new Set(),
      externalParticipantIds: new Set(
        found.map((participant) => participant.id),
      ),
    };
  }
  return { userIds: new Set(), externalParticipantIds: new Set() };
}

// ITEM-R12: one UPDATE that writes only the columns of the plan, so two
// changes of different fields never overwrite each other.
export async function updateItem(
  db: Database,
  item: Pick<ItemForPatch, 'organizationId' | 'id'>,
  changes: ItemChanges,
): Promise<void> {
  await db
    .update(items)
    .set({
      text: changes.text,
      ownerUserId: changes.owner?.userId,
      ownerExternalParticipantId: changes.owner?.externalParticipantId,
      ownerName: changes.owner?.name,
      ownerIsDefault: changes.ownerIsDefault,
      reviewState: changes.reviewState,
      newerExtraction: changes.newerExtraction,
      dueText: changes.dueText,
      dueDate: changes.dueDate,
      actionStatus: changes.actionStatus,
      touchedByHuman: changes.touchedByHuman,
      lastEditedBy: changes.lastEditedBy,
      lastEditedAt: changes.lastEditedAt,
    })
    .where(
      and(eq(items.organizationId, item.organizationId), eq(items.id, item.id)),
    );
}

// ITEM-R10: the requested turn indexes that the meeting's transcript has. No
// query when none is requested.
export async function findExistingTurnIndexes(
  db: Database,
  meetingId: string,
  turnIndexes: readonly number[],
): Promise<ReadonlySet<number>> {
  if (turnIndexes.length === 0) {
    return new Set();
  }
  const found = await db
    .select({ turnIndex: transcriptTurns.turnIndex })
    .from(transcriptTurns)
    .where(
      and(
        eq(transcriptTurns.meetingId, meetingId),
        inArray(transcriptTurns.turnIndex, [...turnIndexes]),
      ),
    );
  return new Set(found.map((turn) => turn.turnIndex));
}

// ITEM-R10: the item and its source turns, in one transaction. Answers the
// new item's id.
export async function insertItem(
  db: Database,
  meeting: Readonly<{ organizationId: string; meetingId: string }>,
  item: NewItem,
): Promise<string> {
  return db.transaction(async (transaction) => {
    const [inserted] = await transaction
      .insert(items)
      .values({
        organizationId: meeting.organizationId,
        meetingId: meeting.meetingId,
        type: item.type,
        text: item.text,
        ownerUserId: item.owner.userId,
        ownerExternalParticipantId: item.owner.externalParticipantId,
        ownerName: item.owner.name,
        ownerIsDefault: item.ownerIsDefault,
        dueText: item.dueText,
        dueDate: item.dueDate,
        actionStatus: item.actionStatus,
        reviewState: item.reviewState,
        origin: item.origin,
        touchedByHuman: item.touchedByHuman,
        newerExtraction: item.newerExtraction,
        lastEditedBy: item.lastEditedBy,
        lastEditedAt: item.lastEditedAt,
      })
      .returning({ id: items.id });
    if (inserted === undefined) {
      throw new Error('The inserted item was not returned');
    }
    if (item.sourceTurns.length > 0) {
      await transaction.insert(itemSources).values(
        item.sourceTurns.map((turnIndex) => ({
          itemId: inserted.id,
          meetingId: meeting.meetingId,
          turnIndex,
        })),
      );
    }
    return inserted.id;
  });
}
