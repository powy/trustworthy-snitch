import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import {
  itemShares,
  items,
  meetingExternalParticipants,
  meetings,
  users,
} from '../../db/schema.js';
import type { ShareRecipient } from './item-share.js';
import type { MyActionRow } from './my-actions.js';
import type { SharedItemRow } from './shared-item.js';

export type ItemForShare = Readonly<{
  id: string;
  organizationId: string;
  meetingId: string;
}>;

// SHARE-R1: the facts the route needs before it can check the access to the
// item's meeting, null when there is no such item.
export async function findItemForShare(
  db: Database,
  itemId: string,
): Promise<ItemForShare | null> {
  const [item] = await db
    .select({
      id: items.id,
      organizationId: items.organizationId,
      meetingId: items.meetingId,
    })
    .from(items)
    .where(eq(items.id, itemId));
  return item ?? null;
}

// SHARE-R2: the user with this id, whatever its organization, null when there
// is none. The rule decides whether it may receive the item.
export async function findShareRecipient(
  db: Database,
  userId: string,
): Promise<ShareRecipient | null> {
  const [recipient] = await db
    .select({ id: users.id, organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, userId));
  return recipient ?? null;
}

// SHARE-R1: sharing again changes nothing, even by another sharer: the first
// sharer and date stay.
export async function insertItemShare(
  db: Database,
  itemShare: Readonly<{
    organizationId: string;
    itemId: string;
    userId: string;
    sharedBy: string;
  }>,
): Promise<void> {
  await db.insert(itemShares).values(itemShare).onConflictDoNothing();
}

export type ItemShareRow = Readonly<{
  userId: string;
  name: string;
  sharedByName: string;
  createdAt: Date;
}>;

// SHARE-R5: the recipients of an item with the name of who shared it, ordered
// by recipient name.
export async function listItemShares(
  db: Database,
  itemId: string,
): Promise<readonly ItemShareRow[]> {
  const recipients = alias(users, 'recipients');
  const sharers = alias(users, 'sharers');
  return db
    .select({
      userId: itemShares.userId,
      name: recipients.name,
      sharedByName: sharers.name,
      createdAt: itemShares.createdAt,
    })
    .from(itemShares)
    .innerJoin(
      recipients,
      and(
        eq(recipients.organizationId, itemShares.organizationId),
        eq(recipients.id, itemShares.userId),
      ),
    )
    .innerJoin(
      sharers,
      and(
        eq(sharers.organizationId, itemShares.organizationId),
        eq(sharers.id, itemShares.sharedBy),
      ),
    )
    .where(eq(itemShares.itemId, itemId))
    .orderBy(asc(recipients.name), asc(itemShares.userId));
}

// The enum-like columns are plain text in the database: they are parsed.
const itemTypeSchema = z.enum(['action', 'decision']);
const actionStatusSchema = z.enum(['open', 'done', 'dropped']).nullable();
const reviewStateSchema = z.enum(['proposed', 'validated', 'rejected']);

function ownerOf(
  row: Readonly<{
    ownerUserName: string | null;
    ownerExternalParticipantName: string | null;
    ownerName: string | null;
  }>,
): Pick<SharedItemRow, 'ownerKind' | 'ownerName'> {
  if (row.ownerUserName !== null) {
    return { ownerKind: 'user', ownerName: row.ownerUserName };
  }
  if (row.ownerExternalParticipantName !== null) {
    return {
      ownerKind: 'external',
      ownerName: row.ownerExternalParticipantName,
    };
  }
  if (row.ownerName !== null) {
    return { ownerKind: 'name', ownerName: row.ownerName };
  }
  throw new Error('An item has no owner.');
}

// SHARE-R6, SHARE-R9: the items shared with the user, newest share first.
// The organization condition is a second guard beside the composite keys. No
// source turn is read.
export async function listSharedItemRows(
  db: Database,
  user: Readonly<{ id: string; organizationId: string }>,
): Promise<readonly SharedItemRow[]> {
  const ownerUsers = alias(users, 'owner_users');
  const sharers = alias(users, 'sharers');
  const rows = await db
    .select({
      id: items.id,
      type: items.type,
      text: items.text,
      ownerUserName: ownerUsers.name,
      ownerExternalParticipantName: meetingExternalParticipants.name,
      ownerName: items.ownerName,
      dueText: items.dueText,
      dueDate: items.dueDate,
      actionStatus: items.actionStatus,
      reviewState: items.reviewState,
      meetingId: meetings.id,
      meetingTitle: meetings.title,
      meetingStartedAt: meetings.startedAt,
      sharedByName: sharers.name,
      sharedAt: itemShares.createdAt,
    })
    .from(itemShares)
    .innerJoin(
      items,
      and(
        eq(items.organizationId, itemShares.organizationId),
        eq(items.id, itemShares.itemId),
      ),
    )
    .innerJoin(
      meetings,
      and(
        eq(meetings.organizationId, items.organizationId),
        eq(meetings.id, items.meetingId),
      ),
    )
    .innerJoin(
      sharers,
      and(
        eq(sharers.organizationId, itemShares.organizationId),
        eq(sharers.id, itemShares.sharedBy),
      ),
    )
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
    .where(
      and(
        eq(itemShares.userId, user.id),
        eq(items.organizationId, user.organizationId),
      ),
    )
    .orderBy(desc(itemShares.createdAt), asc(items.id));
  return rows.map((row) => ({
    id: row.id,
    type: itemTypeSchema.parse(row.type),
    text: row.text,
    ...ownerOf(row),
    dueText: row.dueText,
    dueDate: row.dueDate,
    actionStatus: actionStatusSchema.parse(row.actionStatus),
    reviewState: reviewStateSchema.parse(row.reviewState),
    meetingId: row.meetingId,
    meetingTitle: row.meetingTitle,
    meetingStartedAt: row.meetingStartedAt,
    sharedByName: row.sharedByName,
    sharedAt: row.sharedAt,
  }));
}

// SHARE-R10, SHARE-R9: the open, not rejected actions owned by the user, each
// with the user's share of it when there is one. The organization condition is
// a second guard beside the composite keys. No source turn is read.
export async function listMyActionRows(
  db: Database,
  user: Readonly<{ id: string; organizationId: string }>,
): Promise<readonly MyActionRow[]> {
  const ownerUsers = alias(users, 'owner_users');
  const sharers = alias(users, 'sharers');
  const rows = await db
    .select({
      id: items.id,
      type: items.type,
      text: items.text,
      ownerUserName: ownerUsers.name,
      dueText: items.dueText,
      dueDate: items.dueDate,
      actionStatus: items.actionStatus,
      reviewState: items.reviewState,
      meetingId: meetings.id,
      meetingTitle: meetings.title,
      meetingStartedAt: meetings.startedAt,
      sharedByName: sharers.name,
      sharedAt: itemShares.createdAt,
    })
    .from(items)
    .innerJoin(
      meetings,
      and(
        eq(meetings.organizationId, items.organizationId),
        eq(meetings.id, items.meetingId),
      ),
    )
    .innerJoin(
      ownerUsers,
      and(
        eq(ownerUsers.organizationId, items.organizationId),
        eq(ownerUsers.id, items.ownerUserId),
      ),
    )
    .leftJoin(
      itemShares,
      and(
        eq(itemShares.organizationId, items.organizationId),
        eq(itemShares.itemId, items.id),
        eq(itemShares.userId, user.id),
      ),
    )
    .leftJoin(
      sharers,
      and(
        eq(sharers.organizationId, itemShares.organizationId),
        eq(sharers.id, itemShares.sharedBy),
      ),
    )
    .where(
      and(
        eq(items.ownerUserId, user.id),
        eq(items.organizationId, user.organizationId),
        eq(items.type, 'action'),
        eq(items.actionStatus, 'open'),
        ne(items.reviewState, 'rejected'),
      ),
    );
  return rows.map((row) => ({
    id: row.id,
    type: itemTypeSchema.parse(row.type),
    text: row.text,
    ownerKind: 'user',
    ownerName: row.ownerUserName,
    dueText: row.dueText,
    dueDate: row.dueDate,
    actionStatus: actionStatusSchema.parse(row.actionStatus),
    reviewState: reviewStateSchema.parse(row.reviewState),
    meetingId: row.meetingId,
    meetingTitle: row.meetingTitle,
    meetingStartedAt: row.meetingStartedAt,
    share:
      row.sharedByName === null || row.sharedAt === null
        ? null
        : { sharedByName: row.sharedByName, sharedAt: row.sharedAt },
  }));
}
