import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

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
