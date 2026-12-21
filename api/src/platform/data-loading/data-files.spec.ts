import { z } from 'zod';
import { DataFileError, parseDataFiles, parseFile } from './data-files.js';

const MARKED_VALUE = 'MARKED-VALUE-7f3a';

const validOrganizations = [
  { id: 'org-a', name: 'Fonderie Test Alpha', sector: 'Métallurgie' },
  { id: 'org-b', name: 'Atelier Test Beta', sector: null },
];

const validUsers = [
  {
    id: 'user-a1',
    organization_id: 'org-a',
    name: 'Alice Testeur',
    email: 'alice@alpha.example',
    title: 'Directrice',
    role: 'admin',
  },
  {
    id: 'user-b1',
    organization_id: 'org-b',
    name: 'Bruno Testeur',
    email: 'bruno@beta.example',
    title: null,
    role: 'member',
  },
];

function parse(organizations: unknown, users: unknown) {
  return parseDataFiles({
    organizationsJson: JSON.stringify(organizations),
    usersJson: JSON.stringify(users),
  });
}

function dataFileErrorOf(run: () => unknown): DataFileError {
  try {
    run();
  } catch (error) {
    if (error instanceof DataFileError) {
      return error;
    }
    throw error;
  }
  throw new Error('the call did not throw');
}

function withUser(index: number, change: Record<string, unknown>) {
  return validUsers.map((user, position) =>
    position === index ? { ...user, ...change } : user,
  );
}

describe('parseDataFiles', () => {
  it('BASE-R6: parseDataFiles returns the records of valid files', () => {
    const dataSet = parse(
      validOrganizations,
      withUser(0, { email: 'Alice@Alpha.EXAMPLE', unused_key: 'ignored' }),
    );

    expect(dataSet.organizations).toEqual([
      { sourceId: 'org-a', name: 'Fonderie Test Alpha', sector: 'Métallurgie' },
      { sourceId: 'org-b', name: 'Atelier Test Beta', sector: null },
    ]);
    expect(dataSet.users).toEqual([
      {
        sourceId: 'user-a1',
        organizationSourceId: 'org-a',
        name: 'Alice Testeur',
        email: 'alice@alpha.example',
        title: 'Directrice',
        role: 'admin',
      },
      {
        sourceId: 'user-b1',
        organizationSourceId: 'org-b',
        name: 'Bruno Testeur',
        email: 'bruno@beta.example',
        title: null,
        role: 'member',
      },
    ]);
  });

  it.each([
    {
      label: 'organizations.json is not an array',
      organizations: { id: 'org-a' },
      users: validUsers,
      fileName: 'organizations.json',
      fieldPath: null,
    },
    {
      label: 'an organization has no name',
      organizations: [
        validOrganizations[0],
        { id: 'org-b', sector: MARKED_VALUE },
      ],
      users: validUsers,
      fileName: 'organizations.json',
      fieldPath: '[1].name',
    },
    {
      label: 'an organization id is an empty string',
      organizations: [{ ...validOrganizations[0], id: '' }],
      users: [],
      fileName: 'organizations.json',
      fieldPath: '[0].id',
    },
    {
      label: 'a user email is invalid',
      organizations: validOrganizations,
      users: withUser(1, { email: MARKED_VALUE }),
      fileName: 'users.json',
      fieldPath: '[1].email',
    },
    {
      label: 'a user role is owner',
      organizations: validOrganizations,
      users: withUser(0, { role: 'owner' }),
      fileName: 'users.json',
      fieldPath: '[0].role',
    },
    {
      label: 'a user has no organization_id',
      organizations: validOrganizations,
      users: withUser(0, { organization_id: undefined }),
      fileName: 'users.json',
      fieldPath: '[0].organization_id',
    },
    {
      label: 'a user title is a number',
      organizations: validOrganizations,
      users: withUser(1, { title: 12345 }),
      fileName: 'users.json',
      fieldPath: '[1].title',
    },
  ])(
    'BASE-R6: parseDataFiles names the file and the field of a shape error, never the value ($label)',
    ({ organizations, users, fileName, fieldPath }) => {
      const error = dataFileErrorOf(() => parse(organizations, users));

      expect(error.fileName).toBe(fileName);
      expect(error.fieldPath).toBe(fieldPath);
      expect(error.message).toContain(fileName);
      if (fieldPath !== null) {
        expect(error.message).toContain(fieldPath);
      }
      expect(error.message).not.toContain(MARKED_VALUE);
    },
  );

  it('BASE-R6: parseDataFiles names a file that is not valid JSON', () => {
    const error = dataFileErrorOf(() =>
      parseDataFiles({
        organizationsJson: JSON.stringify(validOrganizations),
        usersJson: `[{ "id": "${MARKED_VALUE}", "organization_id": `,
      }),
    );

    expect(error.fileName).toBe('users.json');
    expect(error.message).toContain('users.json');
    expect(error.message).not.toContain(MARKED_VALUE);
  });

  it('BASE-R6: parseDataFiles refuses a user of an unknown organization', () => {
    const error = dataFileErrorOf(() =>
      parse(validOrganizations, withUser(1, { organization_id: MARKED_VALUE })),
    );

    expect(error.fileName).toBe('users.json');
    expect(error.fieldPath).toBe('[1].organization_id');
    expect(error.message).not.toContain(MARKED_VALUE);
  });

  it('BASE-R6: parseDataFiles refuses duplicate ids and duplicate emails ignoring case', () => {
    const duplicateOrganization = dataFileErrorOf(() =>
      parse(
        [validOrganizations[0], { ...validOrganizations[1], id: 'org-a' }],
        validUsers,
      ),
    );
    expect(duplicateOrganization.fileName).toBe('organizations.json');
    expect(duplicateOrganization.fieldPath).toBe('[1].id');

    const duplicateUser = dataFileErrorOf(() =>
      parse(validOrganizations, withUser(1, { id: 'user-a1' })),
    );
    expect(duplicateUser.fileName).toBe('users.json');
    expect(duplicateUser.fieldPath).toBe('[1].id');

    const duplicateEmail = dataFileErrorOf(() =>
      parse(
        validOrganizations,
        validUsers.map((user, position) => ({
          ...user,
          email:
            position === 0
              ? `${MARKED_VALUE}@alpha.example`
              : `${MARKED_VALUE}@ALPHA.example`,
        })),
      ),
    );
    expect(duplicateEmail.fileName).toBe('users.json');
    expect(duplicateEmail.fieldPath).toBe('[1].email');
    expect(duplicateEmail.message.toLowerCase()).not.toContain(
      MARKED_VALUE.toLowerCase(),
    );
  });
});

describe('parseFile', () => {
  const objectSchema = z.object({
    label: z.string().max(5),
    entries: z.array(z.number()).max(2),
  });
  const OBJECT_REASON = 'must be an object with label and entries';

  function messageOf(value: unknown): string {
    return dataFileErrorOf(() =>
      parseFile(
        'result.json',
        JSON.stringify(value),
        objectSchema,
        OBJECT_REASON,
      ),
    ).message;
  }

  it('a file of the wrong kind is reported with the reason its caller gave, not as a list', () => {
    expect(messageOf([{ label: 'a', entries: [] }])).toBe(
      `result.json: ${OBJECT_REASON}`,
    );
    expect(messageOf(MARKED_VALUE)).toBe(`result.json: ${OBJECT_REASON}`);
  });

  it('a text that is too long and a list that is too large are reported as such, without the value', () => {
    const tooLong = messageOf({ label: `${MARKED_VALUE}`, entries: [] });
    const tooLarge = messageOf({ label: 'a', entries: [1, 2, 3] });

    expect(tooLong).toBe('result.json: label: is too long');
    expect(tooLarge).toBe('result.json: entries: is too large');
  });

  it('BASE-R6: a list file of the wrong kind is still reported as "must be a list"', () => {
    const error = dataFileErrorOf(() => parse({ id: 'org-a' }, validUsers));

    expect(error.message).toBe('organizations.json: must be a list');
  });
});
