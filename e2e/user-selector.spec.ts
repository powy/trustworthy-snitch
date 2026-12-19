import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { messages } from '../web/src/messages/fr.ts';

// The journey reads the names from the sample data files: it never writes one.
type SampleOrganization = { id: string; name: string };
type SampleUser = { organizationId: string; name: string };

const sampleDataDir = join(__dirname, '..', 'sample-data');

function readJsonRecords(fileName: string): Record<string, unknown>[] {
  const parsed: unknown = JSON.parse(
    readFileSync(join(sampleDataDir, fileName), 'utf8'),
  );
  if (!Array.isArray(parsed)) {
    throw new Error(`${fileName} is not a list`);
  }
  return parsed.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) {
      throw new Error(`${fileName} holds an entry that is not an object`);
    }
    return Object.fromEntries(Object.entries(entry));
  });
}

function textField(
  record: Record<string, unknown>,
  field: string,
  fileName: string,
): string {
  const value = record[field];
  if (typeof value !== 'string') {
    throw new Error(`${fileName} has an entry without a text ${field}`);
  }
  return value;
}

function readSampleOrganizations(): SampleOrganization[] {
  return readJsonRecords('organizations.json').map((record) => ({
    id: textField(record, 'id', 'organizations.json'),
    name: textField(record, 'name', 'organizations.json'),
  }));
}

function readSampleUsers(): SampleUser[] {
  return readJsonRecords('users.json').map((record) => ({
    organizationId: textField(record, 'organization_id', 'users.json'),
    name: textField(record, 'name', 'users.json'),
  }));
}

test('BASE-R16: a visitor chooses a user, sees them on every page, and changes user', async ({
  page,
}) => {
  const organizations = readSampleOrganizations();
  const sampleUsers = readSampleUsers();
  const chosenOrganization = organizations[0];
  const chosenUser = sampleUsers.find(
    (user) => user.organizationId === chosenOrganization?.id,
  );
  if (chosenOrganization === undefined || chosenUser === undefined) {
    throw new Error('the sample has no organization with a user');
  }
  const selectorTitle = page.getByRole('heading', {
    name: messages.userSelector.title,
  });
  const header = page.getByRole('banner');
  const changeUserButton = page.getByRole('button', {
    name: messages.currentUser.changeUser,
  });

  // BASE-R17: the sample data banner.
  await page.goto('/');
  await expect(page.getByText(messages.dataSource.sampleBanner)).toBeVisible();

  // The selector: every organization with its users.
  await expect(selectorTitle).toBeVisible();
  for (const organization of organizations) {
    await expect(
      page.getByRole('heading', { level: 2, name: organization.name }),
    ).toBeVisible();
    for (const user of sampleUsers.filter(
      (candidate) => candidate.organizationId === organization.id,
    )) {
      await expect(page.getByRole('button', { name: user.name })).toBeVisible();
    }
  }

  // Choosing a user shows them and their organization.
  await page.getByRole('button', { name: chosenUser.name }).click();
  await expect(header).toContainText(chosenUser.name);
  await expect(header).toContainText(chosenOrganization.name);
  await expect(changeUserButton).toBeVisible();
  await expect(selectorTitle).toBeHidden();

  // After a reload, and on a page that does not exist.
  await page.reload();
  await expect(header).toContainText(chosenUser.name);
  await expect(header).toContainText(chosenOrganization.name);
  await page.goto('/no-such-page');
  await expect(
    page.getByRole('heading', { name: messages.notFound.title }),
  ).toBeVisible();
  await expect(header).toContainText(chosenUser.name);
  await expect(header).toContainText(chosenOrganization.name);

  // Changing user shows the selector again, also after a reload.
  await changeUserButton.click();
  await expect(selectorTitle).toBeVisible();
  await page.reload();
  await expect(selectorTitle).toBeVisible();
  await expect(changeUserButton).toBeHidden();
});

test('BASE-R16: a failed choice of user says so and keeps the selector', async ({
  page,
}) => {
  const firstUser = readSampleUsers()[0];
  if (firstUser === undefined) {
    throw new Error('the sample has no user');
  }
  await page.route('**/api/session', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 404,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          type: 'urn:snitch:problem:user_not_found',
          title: 'The user was not found',
          status: 404,
          code: 'user_not_found',
        }),
      });
    } else {
      await route.continue();
    }
  });

  await page.goto('/');
  await page.getByRole('button', { name: firstUser.name }).click();

  await expect(page.getByRole('alert')).toContainText(
    messages.userSelector.chooseError,
  );
  await expect(
    page.getByRole('heading', { name: messages.userSelector.title }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: messages.currentUser.changeUser }),
  ).toBeHidden();
});
