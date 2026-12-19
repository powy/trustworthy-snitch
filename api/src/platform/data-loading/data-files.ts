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

const nonEmptyText = z.string().min(1);

const organizationFileSchema = z.array(
  z.object({
    id: nonEmptyText,
    name: nonEmptyText,
    sector: z.string().nullable(),
  }),
);

const userFileSchema = z.array(
  z.object({
    id: nonEmptyText,
    organization_id: nonEmptyText,
    name: nonEmptyText,
    email: z.email().transform((email) => email.toLowerCase()),
    title: z.string().nullable(),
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
      return 'must not be empty';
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

function parseFile<Output>(
  fileName: string,
  text: string,
  schema: z.ZodType<Output>,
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
  const reason = fieldPath === null ? 'must be a list' : reasonOf(issue);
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

export function parseDataFiles(files: {
  organizationsJson: string;
  usersJson: string;
  meetingsJson?: string;
}): DataSet {
  if (files.meetingsJson !== undefined) {
    throw new Error('not implemented');
  }
  const organizations = parseFile(
    ORGANIZATIONS_FILE,
    files.organizationsJson,
    organizationFileSchema,
  );
  refuseDuplicates(
    ORGANIZATIONS_FILE,
    'id',
    organizations.map((organization) => organization.id),
  );
  const users = parseFile(USERS_FILE, files.usersJson, userFileSchema);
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
    meetings: [],
  };
}
