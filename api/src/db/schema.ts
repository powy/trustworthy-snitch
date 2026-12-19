import { sql } from 'drizzle-orm';
import {
  check,
  pgTable,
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
