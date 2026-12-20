import { and, asc, desc, eq, notExists, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import {
  extractionRuns,
  itemShares,
  itemSources,
  items,
  meetingExternalParticipants,
  meetingParticipants,
  meetings,
  organizations,
  transcriptTurns,
  users,
} from '../../db/schema.js';
import type { TokenUsage } from './extractor.js';
import type { PlannedItem } from './extracted-items.js';
import type { OrganizationLanguage } from './extraction-prompt.js';
import type { ExtractionRunRow, RunErrorCode } from './run-response.js';
import type { MeetingPeople } from './owner-resolution.js';
import { nextRunStatus, type RunStatus } from './run-status.js';

const UNIQUE_VIOLATION_CODE = '23505';
const UNDEFINED_TABLE_CODE = '42P01';
const ONE_IN_PROGRESS_INDEX = 'extraction_runs_one_in_progress';

type DatabaseTransaction = Parameters<
  Parameters<Database['transaction']>[0]
>[0];

// A database or one of its transactions: the caller decides which one
// (CONTRIBUTING rule 10: the transaction handle is passed as an argument).
export type QueryHandle = Database | DatabaseTransaction;

export type MeetingTurn = Readonly<{
  index: number;
  speaker: string;
  text: string;
}>;

export async function listMeetingTurns(
  db: QueryHandle,
  meetingId: string,
): Promise<readonly MeetingTurn[]> {
  return db
    .select({
      index: transcriptTurns.turnIndex,
      speaker: transcriptTurns.speaker,
      text: transcriptTurns.text,
    })
    .from(transcriptTurns)
    .where(eq(transcriptTurns.meetingId, meetingId))
    .orderBy(asc(transcriptTurns.turnIndex));
}

export async function findLatestRun(
  db: QueryHandle,
  meetingId: string,
): Promise<ExtractionRunRow | null> {
  const [run] = await db
    .select()
    .from(extractionRuns)
    .where(eq(extractionRuns.meetingId, meetingId))
    .orderBy(desc(extractionRuns.createdAt), desc(extractionRuns.id))
    .limit(1);
  return run ?? null;
}

export type NewRun = Readonly<{
  organizationId: string;
  meetingId: string;
  attempt: number;
  extractor: 'replay' | 'llm';
  model: string | null;
  promptVersion: string;
  inputFingerprint: string;
  requestedBy: string;
}>;

// EXT-R2: the partial unique index refuses a second run in progress.
export async function insertPendingRun(
  db: QueryHandle,
  newRun: NewRun,
): Promise<ExtractionRunRow> {
  const [run] = await db
    .insert(extractionRuns)
    .values({ ...newRun, status: 'pending' })
    .returning();
  if (run === undefined) {
    throw new Error('The run was not inserted.');
  }
  return run;
}

// The run, once it is running; null when it is not pending any more (handled
// already, or erased by a reset).
export async function markRunRunning(
  db: QueryHandle,
  runId: string,
): Promise<ExtractionRunRow | null> {
  const [run] = await db
    .update(extractionRuns)
    .set({
      status: nextRunStatus('pending', 'started'),
      startedAt: sql`now()`,
    })
    .where(
      and(eq(extractionRuns.id, runId), eq(extractionRuns.status, 'pending')),
    )
    .returning();
  return run ?? null;
}

// EXT-R5: the update holds only while the run still has the expected status.
export async function markRunFailed(
  db: QueryHandle,
  runId: string,
  expectedStatus: Extract<RunStatus, 'pending' | 'running'>,
  errorCode: RunErrorCode,
): Promise<void> {
  await db
    .update(extractionRuns)
    .set({
      status: nextRunStatus(expectedStatus, 'failed'),
      errorCode,
      finishedAt: sql`now()`,
    })
    .where(
      and(
        eq(extractionRuns.id, runId),
        eq(extractionRuns.status, expectedStatus),
      ),
    );
}

// Runs a stopped process left running: nothing will ever finish them.
export async function markRunningRunsFailed(db: QueryHandle): Promise<void> {
  await db
    .update(extractionRuns)
    .set({
      status: nextRunStatus('running', 'failed'),
      errorCode: 'internal_error',
      finishedAt: sql`now()`,
    })
    .where(eq(extractionRuns.status, 'running'));
}

export async function listPendingRunIds(
  db: QueryHandle,
): Promise<readonly string[]> {
  const rows = await db
    .select({ id: extractionRuns.id })
    .from(extractionRuns)
    .where(eq(extractionRuns.status, 'pending'))
    .orderBy(asc(extractionRuns.createdAt), asc(extractionRuns.id));
  return rows.map((row) => row.id);
}

// Filters on the run's organization too, so the index of
// (organization_id, extraction_run_id) serves the count.
export async function countRunItems(
  db: QueryHandle,
  run: Pick<ExtractionRunRow, 'id' | 'organizationId'>,
): Promise<Readonly<{ actionCount: number; decisionCount: number }>> {
  const rows = await db
    .select({ type: items.type, itemCount: sql<number>`count(*)::int` })
    .from(items)
    .where(
      and(
        eq(items.organizationId, run.organizationId),
        eq(items.extractionRunId, run.id),
      ),
    )
    .groupBy(items.type);
  const countOf = (type: 'action' | 'decision') =>
    rows.find((row) => row.type === type)?.itemCount ?? 0;
  return { actionCount: countOf('action'), decisionCount: countOf('decision') };
}

export async function findMeetingForExtraction(
  db: QueryHandle,
  meetingId: string,
): Promise<Readonly<{
  startedAt: Date;
  ownerId: string;
  organizationLanguage: OrganizationLanguage;
}> | null> {
  const [meeting] = await db
    .select({
      startedAt: meetings.startedAt,
      ownerId: meetings.ownerId,
      organizationLanguage: organizations.language,
    })
    .from(meetings)
    .innerJoin(organizations, eq(organizations.id, meetings.organizationId))
    .where(eq(meetings.id, meetingId));
  if (meeting === undefined) {
    return null;
  }
  return {
    ...meeting,
    organizationLanguage: organizationLanguageSchema.parse(
      meeting.organizationLanguage,
    ),
  };
}

const organizationLanguageSchema = z.literal('fr');

// The meeting a data file names (EXT-R20), with its organization's language.
export async function findMeetingBySourceId(
  db: QueryHandle,
  sourceId: string,
): Promise<Readonly<{
  id: string;
  startedAt: Date;
  organizationLanguage: OrganizationLanguage;
}> | null> {
  const [meeting] = await db
    .select({
      id: meetings.id,
      startedAt: meetings.startedAt,
      organizationLanguage: organizations.language,
    })
    .from(meetings)
    .innerJoin(organizations, eq(organizations.id, meetings.organizationId))
    .where(eq(meetings.sourceId, sourceId));
  if (meeting === undefined) {
    return null;
  }
  return {
    ...meeting,
    organizationLanguage: organizationLanguageSchema.parse(
      meeting.organizationLanguage,
    ),
  };
}

export async function findMeetingPeople(
  db: QueryHandle,
  meetingId: string,
  meetingOwnerId: string,
): Promise<MeetingPeople> {
  const participants = await db
    .select({ userId: users.id, name: users.name })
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
    })
    .from(meetingExternalParticipants)
    .where(eq(meetingExternalParticipants.meetingId, meetingId))
    .orderBy(asc(meetingExternalParticipants.name));
  return {
    meetingOwner: { userId: meetingOwnerId },
    participants,
    externalParticipants,
  };
}

function ownerColumnsOf(item: PlannedItem) {
  const { owner } = item;
  switch (owner.kind) {
    case 'user':
      return {
        ownerUserId: owner.userId,
        ownerExternalParticipantId: null,
        ownerName: null,
        ownerIsDefault: owner.isDefault,
      };
    case 'external':
      return {
        ownerUserId: null,
        ownerExternalParticipantId: owner.externalParticipantId,
        ownerName: null,
        ownerIsDefault: false,
      };
    case 'name':
      return {
        ownerUserId: null,
        ownerExternalParticipantId: null,
        ownerName: owner.name,
        ownerIsDefault: false,
      };
  }
}

// EXT-R16: the items of machine origin that no human touched are replaced by
// the new ones; every other item (created or changed by a human) stays as it
// is and gets the mark "a newer extraction exists".
// An item that has an item share stays too, as if a human had touched it
// (EXT-D5, SHARE-R6): deleting it would fail on the foreign key of
// item_shares, and a cascade would silently take it from its recipient.
// Items are inserted one by one so that their identifiers, which grow with
// time, follow the order of the output.
export async function replaceMachineItems(
  transaction: DatabaseTransaction,
  run: Pick<ExtractionRunRow, 'id' | 'organizationId' | 'meetingId'>,
  plannedItems: readonly PlannedItem[],
): Promise<void> {
  await transaction
    .delete(items)
    .where(
      and(
        eq(items.meetingId, run.meetingId),
        eq(items.origin, 'machine'),
        eq(items.touchedByHuman, false),
        notExists(
          transaction
            .select({ itemId: itemShares.itemId })
            .from(itemShares)
            .where(eq(itemShares.itemId, items.id)),
        ),
      ),
    );
  await transaction
    .update(items)
    .set({ newerExtraction: true })
    .where(eq(items.meetingId, run.meetingId));
  for (const plannedItem of plannedItems) {
    const [inserted] = await transaction
      .insert(items)
      .values({
        organizationId: run.organizationId,
        meetingId: run.meetingId,
        type: plannedItem.type,
        text: plannedItem.text,
        ...ownerColumnsOf(plannedItem),
        dueText: plannedItem.dueText,
        dueDate: plannedItem.dueDate,
        actionStatus: plannedItem.actionStatus,
        reviewState: plannedItem.reviewState,
        origin: plannedItem.origin,
        extractionRunId: run.id,
      })
      .returning({ id: items.id });
    if (inserted === undefined) {
      throw new Error('An item was not inserted.');
    }
    await transaction.insert(itemSources).values(
      plannedItem.sourceTurns.map((turnIndex) => ({
        itemId: inserted.id,
        meetingId: run.meetingId,
        turnIndex,
      })),
    );
  }
}

// EXT-R5, EXT-R15: the run is done only if it was still running.
export async function markRunDone(
  db: QueryHandle,
  runId: string,
  droppedItems: number,
): Promise<boolean> {
  const updated = await db
    .update(extractionRuns)
    .set({
      status: nextRunStatus('running', 'succeeded'),
      droppedItems,
      finishedAt: sql`now()`,
    })
    .where(
      and(eq(extractionRuns.id, runId), eq(extractionRuns.status, 'running')),
    )
    .returning({ id: extractionRuns.id });
  return updated.length > 0;
}

// LLM-R6: the tokens a model call spent, recorded before the output is
// validated so that an invalid answer keeps its counts.
export async function recordRunTokens(
  db: QueryHandle,
  runId: string,
  usage: TokenUsage,
): Promise<void> {
  await db
    .update(extractionRuns)
    .set({
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
    })
    .where(
      and(eq(extractionRuns.id, runId), eq(extractionRuns.status, 'running')),
    );
}

const postgresErrorSchema = z.object({
  code: z.string(),
  constraint: z.string().optional(),
});

// The PostgreSQL error, which the database driver may wrap as the cause of its
// own, or null for any other error.
function postgresErrorOf(
  error: unknown,
): z.infer<typeof postgresErrorSchema> | null {
  const direct = postgresErrorSchema.safeParse(error);
  if (direct.success) {
    return direct.data;
  }
  const wrapped = postgresErrorSchema.safeParse(
    error instanceof Error ? error.cause : undefined,
  );
  return wrapped.success ? wrapped.data : null;
}

// EXT-R2: true when the error says a second run was in progress.
export function isOneInProgressViolation(error: unknown): boolean {
  const postgresError = postgresErrorOf(error);
  return (
    postgresError?.code === UNIQUE_VIOLATION_CODE &&
    postgresError.constraint === ONE_IN_PROGRESS_INDEX
  );
}

// True when the database has no table yet: the migrations were not applied.
export function isMissingTableError(error: unknown): boolean {
  return postgresErrorOf(error)?.code === UNDEFINED_TABLE_CODE;
}
