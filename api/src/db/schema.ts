import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// drizzle-orm has no bytea column type.
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

export const organizations = pgTable(
  'organizations',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    sourceId: text('source_id').notNull().unique(),
    name: text('name').notNull(),
    sector: text('sector'),
    language: text('language').notNull().default('fr'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check('organizations_language_check', sql`${table.language} in ('fr')`),
  ],
);

export const users = pgTable(
  'users',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    sourceId: text('source_id').notNull().unique(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    title: text('title'),
    role: text('role').notNull(),
    // AUTH-R1: an argon2id hash, null for a user who cannot sign in.
    passwordHash: text('password_hash'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'users_email_lowercase_check',
      sql`${table.email} = lower(${table.email})`,
    ),
    check('users_role_check', sql`${table.role} in ('admin', 'member')`),
    unique('users_organization_id_id_unique').on(
      table.organizationId,
      table.id,
    ),
  ],
);

// AUTH-R4: only the SHA-256 of the session token is stored. No
// organization_id: the user belongs to one, and the spec lists the columns.
export const sessions = pgTable('sessions', {
  id: uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  tokenHash: bytea('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const dataLoads = pgTable(
  'data_loads',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    source: text('source').notNull(),
    loadedAt: timestamp('loaded_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'data_loads_source_check',
      sql`${table.source} in ('sample', 'data')`,
    ),
    // A constant expression: every row has the same key, so at most one row.
    uniqueIndex('data_loads_single_row').on(sql`(true)`),
  ],
);

export const meetings = pgTable(
  'meetings',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    sourceId: text('source_id').notNull().unique(),
    title: text('title').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    ownerId: uuid('owner_id').notNull(),
    languages: text('languages').array().notNull(),
    source: text('source').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'meetings_source_check',
      sql`${table.source} in ('assistant', 'import')`,
    ),
    unique('meetings_organization_id_id_unique').on(
      table.organizationId,
      table.id,
    ),
    foreignKey({
      columns: [table.organizationId, table.ownerId],
      foreignColumns: [users.organizationId, users.id],
      name: 'meetings_owner_fk',
    }),
  ],
);

export const meetingParticipants = pgTable(
  'meeting_participants',
  {
    organizationId: uuid('organization_id').notNull(),
    meetingId: uuid('meeting_id').notNull(),
    userId: uuid('user_id').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.meetingId, table.userId] }),
    foreignKey({
      columns: [table.organizationId, table.meetingId],
      foreignColumns: [meetings.organizationId, meetings.id],
      name: 'meeting_participants_meeting_fk',
    }),
    foreignKey({
      columns: [table.organizationId, table.userId],
      foreignColumns: [users.organizationId, users.id],
      name: 'meeting_participants_user_fk',
    }),
    index('meeting_participants_user_id_index').on(table.userId),
  ],
);

export const meetingExternalParticipants = pgTable(
  'meeting_external_participants',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id').notNull(),
    meetingId: uuid('meeting_id').notNull(),
    name: text('name').notNull(),
    company: text('company'),
    title: text('title'),
  },
  (table) => [
    unique('meeting_external_participants_organization_id_id_unique').on(
      table.organizationId,
      table.id,
    ),
    foreignKey({
      columns: [table.organizationId, table.meetingId],
      foreignColumns: [meetings.organizationId, meetings.id],
      name: 'meeting_external_participants_meeting_fk',
    }),
  ],
);

// The recipient may belong to another organization: user_id references users
// alone (the one exception of rule 4).
export const meetingShares = pgTable(
  'meeting_shares',
  {
    organizationId: uuid('organization_id').notNull(),
    meetingId: uuid('meeting_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.meetingId, table.userId] }),
    foreignKey({
      columns: [table.organizationId, table.meetingId],
      foreignColumns: [meetings.organizationId, meetings.id],
      name: 'meeting_shares_meeting_fk',
    }),
    index('meeting_shares_user_id_index').on(table.userId),
  ],
);

export const transcriptTurns = pgTable(
  'transcript_turns',
  {
    organizationId: uuid('organization_id').notNull(),
    meetingId: uuid('meeting_id').notNull(),
    turnIndex: integer('turn_index').notNull(),
    speaker: text('speaker').notNull(),
    startSeconds: numeric('start_seconds', { mode: 'number' }).notNull(),
    endSeconds: numeric('end_seconds', { mode: 'number' }).notNull(),
    text: text('text').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.meetingId, table.turnIndex] }),
    foreignKey({
      columns: [table.organizationId, table.meetingId],
      foreignColumns: [meetings.organizationId, meetings.id],
      name: 'transcript_turns_meeting_fk',
    }),
  ],
);

// EXT-R19: the result the replay extractor returns for a meeting, loaded with
// the data. The payload is untrusted until a run validates it (EXT-R10).
export const recordedExtractions = pgTable(
  'recorded_extractions',
  {
    organizationId: uuid('organization_id').notNull(),
    meetingId: uuid('meeting_id').primaryKey(),
    payload: jsonb('payload').notNull(),
    failFirstAttempt: boolean('fail_first_attempt').notNull().default(false),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.meetingId],
      foreignColumns: [meetings.organizationId, meetings.id],
      name: 'recorded_extractions_meeting_fk',
    }),
  ],
);

export const extractionRuns = pgTable(
  'extraction_runs',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id').notNull(),
    meetingId: uuid('meeting_id').notNull(),
    status: text('status').notNull(),
    attempt: integer('attempt').notNull(),
    extractor: text('extractor').notNull(),
    model: text('model'),
    promptVersion: text('prompt_version').notNull(),
    inputFingerprint: text('input_fingerprint').notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    droppedItems: integer('dropped_items').notNull().default(0),
    errorCode: text('error_code'),
    requestedBy: uuid('requested_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    check(
      'extraction_runs_status_check',
      sql`${table.status} in ('pending', 'running', 'done', 'failed')`,
    ),
    check(
      'extraction_runs_extractor_check',
      sql`${table.extractor} in ('replay', 'llm')`,
    ),
    check(
      'extraction_runs_error_code_check',
      sql`${table.errorCode} is null or ${table.errorCode} in ('no_recorded_result', 'simulated_failure', 'invalid_output', 'provider_unavailable', 'provider_error', 'internal_error')`,
    ),
    check('extraction_runs_attempt_check', sql`${table.attempt} >= 1`),
    check(
      'extraction_runs_dropped_items_check',
      sql`${table.droppedItems} >= 0`,
    ),
    unique('extraction_runs_organization_id_id_unique').on(
      table.organizationId,
      table.id,
    ),
    foreignKey({
      columns: [table.organizationId, table.meetingId],
      foreignColumns: [meetings.organizationId, meetings.id],
      name: 'extraction_runs_meeting_fk',
    }),
    foreignKey({
      columns: [table.organizationId, table.requestedBy],
      foreignColumns: [users.organizationId, users.id],
      name: 'extraction_runs_requested_by_fk',
    }),
    // EXT-R2: at most one run of a meeting is pending or running.
    uniqueIndex('extraction_runs_one_in_progress')
      .on(table.meetingId)
      .where(sql`${table.status} in ('pending', 'running')`),
    index('extraction_runs_meeting_id_created_at_index').on(
      table.meetingId,
      table.createdAt,
    ),
  ],
);

export const items = pgTable(
  'items',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid('organization_id').notNull(),
    meetingId: uuid('meeting_id').notNull(),
    type: text('type').notNull(),
    text: text('text').notNull(),
    ownerUserId: uuid('owner_user_id'),
    ownerExternalParticipantId: uuid('owner_external_participant_id'),
    ownerName: text('owner_name'),
    ownerIsDefault: boolean('owner_is_default').notNull().default(false),
    dueText: text('due_text'),
    dueDate: date('due_date', { mode: 'string' }),
    actionStatus: text('action_status'),
    reviewState: text('review_state').notNull(),
    origin: text('origin').notNull(),
    touchedByHuman: boolean('touched_by_human').notNull().default(false),
    newerExtraction: boolean('newer_extraction').notNull().default(false),
    extractionRunId: uuid('extraction_run_id'),
    lastEditedBy: uuid('last_edited_by'),
    lastEditedAt: timestamp('last_edited_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check('items_type_check', sql`${table.type} in ('action', 'decision')`),
    check(
      'items_one_owner_check',
      sql`num_nonnulls(${table.ownerUserId}, ${table.ownerExternalParticipantId}, ${table.ownerName}) = 1`,
    ),
    check(
      'items_action_status_presence_check',
      sql`(${table.type} = 'action') = (${table.actionStatus} is not null)`,
    ),
    check(
      'items_action_status_value_check',
      sql`${table.actionStatus} is null or ${table.actionStatus} in ('open', 'done', 'dropped')`,
    ),
    check(
      'items_due_only_for_action_check',
      sql`${table.type} = 'action' or (${table.dueText} is null and ${table.dueDate} is null)`,
    ),
    check(
      'items_review_state_check',
      sql`${table.reviewState} in ('proposed', 'validated', 'rejected')`,
    ),
    check('items_origin_check', sql`${table.origin} in ('machine', 'human')`),
    unique('items_organization_id_id_unique').on(
      table.organizationId,
      table.id,
    ),
    unique('items_meeting_id_id_unique').on(table.meetingId, table.id),
    foreignKey({
      columns: [table.organizationId, table.meetingId],
      foreignColumns: [meetings.organizationId, meetings.id],
      name: 'items_meeting_fk',
    }),
    foreignKey({
      columns: [table.organizationId, table.ownerUserId],
      foreignColumns: [users.organizationId, users.id],
      name: 'items_owner_user_fk',
    }),
    foreignKey({
      columns: [table.organizationId, table.ownerExternalParticipantId],
      foreignColumns: [
        meetingExternalParticipants.organizationId,
        meetingExternalParticipants.id,
      ],
      name: 'items_owner_external_participant_fk',
    }),
    foreignKey({
      columns: [table.organizationId, table.extractionRunId],
      foreignColumns: [extractionRuns.organizationId, extractionRuns.id],
      name: 'items_extraction_run_fk',
    }),
    foreignKey({
      columns: [table.organizationId, table.lastEditedBy],
      foreignColumns: [users.organizationId, users.id],
      name: 'items_last_edited_by_fk',
    }),
    index('items_meeting_id_index').on(table.meetingId),
    // The count of a run's items, and the composite foreign key to the run.
    index('items_organization_id_extraction_run_id_index').on(
      table.organizationId,
      table.extractionRunId,
    ),
  ],
);

// SHARE-R3: the composite references make an item share whose recipient or
// sharer is of another organization than the item impossible to store. No
// cascade: a deleted item with shares is refused, never silently taken from
// its recipients.
export const itemShares = pgTable(
  'item_shares',
  {
    organizationId: uuid('organization_id').notNull(),
    itemId: uuid('item_id').notNull(),
    userId: uuid('user_id').notNull(),
    sharedBy: uuid('shared_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.itemId, table.userId] }),
    foreignKey({
      columns: [table.organizationId, table.itemId],
      foreignColumns: [items.organizationId, items.id],
      name: 'item_shares_item_fk',
    }),
    foreignKey({
      columns: [table.organizationId, table.userId],
      foreignColumns: [users.organizationId, users.id],
      name: 'item_shares_user_fk',
    }),
    foreignKey({
      columns: [table.organizationId, table.sharedBy],
      foreignColumns: [users.organizationId, users.id],
      name: 'item_shares_shared_by_fk',
    }),
    // GET /api/shared-items reads the shares of one recipient.
    index('item_shares_user_id_index').on(table.userId),
  ],
);

// A source cites a turn of its own item's meeting. No organization_id: the
// spec lists the columns.
export const itemSources = pgTable(
  'item_sources',
  {
    itemId: uuid('item_id').notNull(),
    meetingId: uuid('meeting_id').notNull(),
    turnIndex: integer('turn_index').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.itemId, table.turnIndex] }),
    foreignKey({
      columns: [table.meetingId, table.itemId],
      foreignColumns: [items.meetingId, items.id],
      name: 'item_sources_item_fk',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.meetingId, table.turnIndex],
      foreignColumns: [transcriptTurns.meetingId, transcriptTurns.turnIndex],
      name: 'item_sources_turn_fk',
    }),
    // The sources of a meeting's items, and the composite foreign key.
    index('item_sources_meeting_id_item_id_index').on(
      table.meetingId,
      table.itemId,
    ),
  ],
);
