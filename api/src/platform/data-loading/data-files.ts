import { z } from 'zod';
import type { MeetingRecord } from './meeting-files.js';

export type DataSourceKind = 'sample' | 'data';

export type OrganizationRecord = Readonly<{
  sourceId: string;
  name: string;
  sector: string | null;
}>;

export type UserRecord = Readonly<{
  sourceId: string;
  organizationSourceId: string;
  name: string;
  email: string;
  title: string | null;
  role: 'admin' | 'member';
}>;

export type {
  ExternalParticipantRecord,
  MeetingRecord,
  TranscriptTurnRecord,
} from './meeting-files.js';

export type DataSet = Readonly<{
  organizations: readonly OrganizationRecord[];
  users: readonly UserRecord[];
  meetings: readonly MeetingRecord[];
}>;

// Names the file and the field, never a value of the file.
export class DataFileError extends Error {
  constructor(
    readonly fileName: string,
    readonly fieldPath: string | null,
    reason: string,
  ) {
    super(
      fieldPath === null
        ? `${fileName}: ${reason}`
        : `${fileName}: ${fieldPath}: ${reason}`,
    );
    this.name = 'DataFileError';
  }
}

const ORGANIZATIONS_FILE = 'organizations.json';
const USERS_FILE = 'users.json';

// PostgreSQL cannot store a NUL character in a text column.
export const storableText = z
  .string()
  .refine((text) => !text.includes('\u0000'));

const nonEmptyText = storableText.min(1);

const organizationFileSchema = z.array(
  z.object({
    id: nonEmptyText,
    name: nonEmptyText,
    sector: storableText.nullable(),
  }),
);

const userFileSchema = z.array(
  z.object({
    id: nonEmptyText,
    organization_id: nonEmptyText,
    name: nonEmptyText,
    email: z.email().transform((email) => email.toLowerCase()),
    title: storableText.nullable(),
    role: z.enum(['admin', 'member']),
  }),
);

// The reasons are written here, from the kind of issue only: the messages of
// zod can quote the input.
function reasonOf(issue: z.core.$ZodIssue): string {
  switch (issue.code) {
    case 'invalid_type':
      return `expected ${issue.expected}`;
    case 'too_small':
      return issue.origin === 'string' ? 'must not be empty' : 'is too small';
    case 'too_big':
      return issue.origin === 'string' ? 'is too long' : 'is too large';
    case 'invalid_format':
      return 'is not a valid value';
    case 'invalid_value':
      return 'is not one of the allowed values';
    default:
      return 'is not valid';
  }
}

// `[2].email`: the index in brackets, the keys after a dot.
function fieldPathOf(path: readonly PropertyKey[]): string | null {
  if (path.length === 0) {
    return null;
  }
  return path
    .map((key) => (typeof key === 'number' ? `[${key}]` : `.${String(key)}`))
    .join('')
    .replace(/^\./, '');
}

function parseJson(fileName: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new DataFileError(fileName, null, 'is not valid JSON');
  }
}

export const MUST_BE_A_LIST = 'must be a list';

// topLevelReason is what the file as a whole must be: it is the reason given
// when the file is of another kind (a list where an object is expected).
export function parseFile<Output>(
  fileName: string,
  text: string,
  schema: z.ZodType<Output>,
  topLevelReason: string,
): Output {
  const parsed = schema.safeParse(parseJson(fileName, text));
  if (parsed.success) {
    return parsed.data;
  }
  const [issue] = parsed.error.issues;
  if (issue === undefined) {
    throw new DataFileError(fileName, null, 'is not valid');
  }
  const fieldPath = fieldPathOf(issue.path);
  const reason = fieldPath === null ? topLevelReason : reasonOf(issue);
  throw new DataFileError(fileName, fieldPath, reason);
}

// The position of the first value that was already seen, or null.
function firstDuplicateIndex(values: readonly string[]): number | null {
  const seen = new Set<string>();
  for (const [index, value] of values.entries()) {
    if (seen.has(value)) {
      return index;
    }
    seen.add(value);
  }
  return null;
}

function refuseDuplicates(
  fileName: string,
  fieldName: 'id' | 'email',
  values: readonly string[],
): void {
  const index = firstDuplicateIndex(values);
  if (index !== null) {
    throw new DataFileError(
      fileName,
      `[${index}].${fieldName}`,
      'is already used by an earlier entry',
    );
  }
}

const MEETINGS_FILE = 'meetings.json';

const optionalText = storableText.nullish().transform((text) => text ?? null);

const meetingFileSchema = z.array(
  z.object({
    id: nonEmptyText,
    organization_id: nonEmptyText,
    title: nonEmptyText,
    started_at: z.iso.datetime({ offset: true }),
    duration_minutes: z.int().min(0).max(2_147_483_647),
    owner_id: nonEmptyText,
    participant_ids: z.array(nonEmptyText),
    external_participants: z.array(
      z.object({
        name: nonEmptyText,
        company: optionalText,
        title: optionalText,
      }),
    ),
    shared_with: z.array(nonEmptyText),
    language: storableText.refine((language) =>
      languagesOf(language).every(Boolean),
    ),
    source: z.enum(['assistant', 'import']),
    transcript: nonEmptyText,
  }),
);

// "fr, en" -> ['fr', 'en']
function languagesOf(language: string): string[] {
  return language.split(',').map((part) => part.trim());
}

type KnownUsers = ReadonlyMap<string, string>;

function refuseMeetingField(
  meetingPosition: number,
  field: string,
  reason: string,
): never {
  throw new DataFileError(
    MEETINGS_FILE,
    `[${meetingPosition}].${field}`,
    reason,
  );
}

// A participant of the meeting's organization, listed once.
function checkParticipants(
  meetingPosition: number,
  participantSourceIds: readonly string[],
  organizationSourceId: string,
  userOrganizations: KnownUsers,
): void {
  const seen = new Set<string>();
  for (const [index, sourceId] of participantSourceIds.entries()) {
    const field = `participant_ids[${index}]`;
    if (userOrganizations.get(sourceId) !== organizationSourceId) {
      refuseMeetingField(
        meetingPosition,
        field,
        'names no user of the meeting organization',
      );
    }
    if (seen.has(sourceId)) {
      refuseMeetingField(meetingPosition, field, 'is listed twice');
    }
    seen.add(sourceId);
  }
}

// A recipient may belong to another organization (MEET-Q1).
function checkShareRecipients(
  meetingPosition: number,
  recipientSourceIds: readonly string[],
  userOrganizations: KnownUsers,
): void {
  const seen = new Set<string>();
  for (const [index, sourceId] of recipientSourceIds.entries()) {
    const field = `shared_with[${index}]`;
    if (!userOrganizations.has(sourceId)) {
      refuseMeetingField(meetingPosition, field, 'names no user');
    }
    if (seen.has(sourceId)) {
      refuseMeetingField(meetingPosition, field, 'is listed twice');
    }
    seen.add(sourceId);
  }
}

// MEET-R1, MEET-R2: every reference is checked here, before anything is written.
function parseMeetingRecords(
  meetingsJson: string,
  organizationSourceIds: ReadonlySet<string>,
  userOrganizations: KnownUsers,
): MeetingRecord[] {
  const entries = parseFile(
    MEETINGS_FILE,
    meetingsJson,
    meetingFileSchema,
    MUST_BE_A_LIST,
  );
  refuseDuplicates(
    MEETINGS_FILE,
    'id',
    entries.map((entry) => entry.id),
  );
  return entries.map((entry, position) => {
    if (!organizationSourceIds.has(entry.organization_id)) {
      refuseMeetingField(
        position,
        'organization_id',
        'names no organization of organizations.json',
      );
    }
    if (userOrganizations.get(entry.owner_id) !== entry.organization_id) {
      refuseMeetingField(
        position,
        'owner_id',
        'names no user of the meeting organization',
      );
    }
    checkParticipants(
      position,
      entry.participant_ids,
      entry.organization_id,
      userOrganizations,
    );
    checkShareRecipients(position, entry.shared_with, userOrganizations);

    const ownerIsListed = entry.participant_ids.includes(entry.owner_id);
    return {
      sourceId: entry.id,
      organizationSourceId: entry.organization_id,
      title: entry.title,
      startedAt: new Date(entry.started_at),
      durationMinutes: entry.duration_minutes,
      ownerSourceId: entry.owner_id,
      participantSourceIds: ownerIsListed
        ? entry.participant_ids
        : [...entry.participant_ids, entry.owner_id],
      externalParticipants: entry.external_participants,
      sharedWithSourceIds: entry.shared_with,
      languages: languagesOf(entry.language),
      source: entry.source,
      transcriptPath: entry.transcript,
    };
  });
}

export function parseDataFiles(files: {
  organizationsJson: string;
  usersJson: string;
  meetingsJson?: string;
}): DataSet {
  const organizations = parseFile(
    ORGANIZATIONS_FILE,
    files.organizationsJson,
    organizationFileSchema,
    MUST_BE_A_LIST,
  );
  refuseDuplicates(
    ORGANIZATIONS_FILE,
    'id',
    organizations.map((organization) => organization.id),
  );
  const users = parseFile(
    USERS_FILE,
    files.usersJson,
    userFileSchema,
    MUST_BE_A_LIST,
  );
  refuseDuplicates(
    USERS_FILE,
    'id',
    users.map((user) => user.id),
  );
  refuseDuplicates(
    USERS_FILE,
    'email',
    users.map((user) => user.email),
  );

  const organizationIds = new Set(
    organizations.map((organization) => organization.id),
  );
  const unknownOrganizationIndex = users.findIndex(
    (user) => !organizationIds.has(user.organization_id),
  );
  if (unknownOrganizationIndex !== -1) {
    throw new DataFileError(
      USERS_FILE,
      `[${unknownOrganizationIndex}].organization_id`,
      'names no organization of organizations.json',
    );
  }

  return {
    organizations: organizations.map((organization) => ({
      sourceId: organization.id,
      name: organization.name,
      sector: organization.sector,
    })),
    users: users.map((user) => ({
      sourceId: user.id,
      organizationSourceId: user.organization_id,
      name: user.name,
      email: user.email,
      title: user.title,
      role: user.role,
    })),
    meetings:
      files.meetingsJson === undefined
        ? []
        : parseMeetingRecords(
            files.meetingsJson,
            organizationIds,
            new Map(users.map((user) => [user.id, user.organization_id])),
          ),
  };
}
