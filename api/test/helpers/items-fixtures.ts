import { and, eq } from 'drizzle-orm';
import type { Database } from '../../src/core/database/database.js';
import {
  items,
  meetingExternalParticipants,
  meetings,
} from '../../src/db/schema.js';
import {
  itemsPath,
  itemsResponseSchema,
  startRun,
  waitForRunToFinish,
  type ItemBody,
  type UserAgent,
} from './extraction-data.js';

export function itemPath(itemId: string): string {
  return `/api/items/${itemId}`;
}

// The database row of an item, every column: for before/after comparisons.
export async function itemRowOf(db: Database, itemId: string) {
  const [row] = await db.select().from(items).where(eq(items.id, itemId));
  if (row === undefined) {
    throw new Error('the item is not in the database');
  }
  return row;
}

// The items of a meeting as the list answers them.
export async function listedItemsOf(
  agent: UserAgent,
  meetingId: string,
): Promise<ItemBody[]> {
  const response = await agent.get(itemsPath(meetingId));
  expect(response.status).toBe(200);
  return itemsResponseSchema.parse(response.body).items;
}

export function itemWithText(
  listed: readonly ItemBody[],
  text: string,
): ItemBody {
  const found = listed.find((item) => item.text === text);
  if (found === undefined) {
    throw new Error('the list has no item with this text');
  }
  return found;
}

// Runs the extraction of the extract meeting as the given user and answers the
// items it produced.
export async function runExtractionAndListItems(
  agent: UserAgent,
  meetingId: string,
): Promise<ItemBody[]> {
  expect((await startRun(agent, meetingId)).status).toBe(202);
  expect((await waitForRunToFinish(agent, meetingId)).status).toBe('done');
  return listedItemsOf(agent, meetingId);
}

export async function externalParticipantIdOf(
  db: Database,
  meetingSourceId: string,
  name: string,
): Promise<string> {
  const [meeting] = await db
    .select({ id: meetings.id })
    .from(meetings)
    .where(eq(meetings.sourceId, meetingSourceId));
  if (meeting === undefined) {
    throw new Error(`no meeting under ${meetingSourceId}`);
  }
  const [participant] = await db
    .select({ id: meetingExternalParticipants.id })
    .from(meetingExternalParticipants)
    .where(
      and(
        eq(meetingExternalParticipants.meetingId, meeting.id),
        eq(meetingExternalParticipants.name, name),
      ),
    );
  if (participant === undefined) {
    throw new Error(`no external participant ${name} in ${meetingSourceId}`);
  }
  return participant.id;
}

// One item row inserted straight in the database for each meeting, with an
// owner by name: the id of the item of each meeting, read back.
export async function insertOneItemPerMeeting(
  db: Database,
): Promise<ReadonlyMap<string, string>> {
  const meetingRows = await db
    .select({ id: meetings.id, organizationId: meetings.organizationId })
    .from(meetings);
  const itemIdByMeetingId = new Map<string, string>();
  for (const meeting of meetingRows) {
    const [inserted] = await db
      .insert(items)
      .values({
        organizationId: meeting.organizationId,
        meetingId: meeting.id,
        type: 'decision',
        text: 'Décision insérée pour le test',
        ownerName: 'Invité de test',
        reviewState: 'proposed',
        origin: 'machine',
      })
      .returning({ id: items.id });
    if (inserted === undefined) {
      throw new Error('the item was not inserted');
    }
    itemIdByMeetingId.set(meeting.id, inserted.id);
  }
  return itemIdByMeetingId;
}
