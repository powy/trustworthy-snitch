import { and, asc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Database } from '../../core/database/database.js';
import { itemShares, items, users } from '../../db/schema.js';
import type { ShareRecipient } from './item-share.js';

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
