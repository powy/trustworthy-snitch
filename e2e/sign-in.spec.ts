import { expect, test } from '@playwright/test';
import { messages } from '../web/src/messages/fr.ts';
import { readSampleOrganizations, readSampleUsers } from './sample-data.ts';
import { DEMO_PASSWORD } from './session.ts';

// The journey reads the organizations from the sample data file: it never
// writes a name.
function readSampleOrganizationName(organizationId: string): string {
  const organization = readSampleOrganizations().find(
    (candidate) => candidate.id === organizationId,
  );
  if (organization === undefined) {
    throw new Error('the sample has a user in no organization');
  }
  return organization.name;
}

test('AUTH-R11, BASE-R16, BASE-R17: a visitor signs in with the form, a wrong pair shows one message, the user is seen on every page, and signing out shows the form again', async ({
  page,
}) => {
  const sampleUsers = readSampleUsers();
  const chosenUser = sampleUsers[0];
  if (chosenUser === undefined) {
    throw new Error('the sample has no user');
  }
  const chosenOrganizationName = readSampleOrganizationName(
    chosenUser.organizationId,
  );
  const signInTitle = page.getByRole('heading', {
    name: messages.signIn.title,
  });
  const emailInput = page.getByLabel(messages.signIn.email);
  const passwordInput = page.getByLabel(messages.signIn.password);
  const submitButton = page.getByRole('button', {
    name: messages.signIn.submit,
    exact: true,
  });
  const alert = page.getByRole('alert');
  const header = page.getByRole('banner');
  const signOutButton = header.getByRole('button', {
    name: messages.currentUser.signOut,
  });

  // BASE-R17: the sample data banner.
  await page.goto('/');
  await expect(page.getByText(messages.dataSource.sampleBanner)).toBeVisible();

  // The form, and the sample users' emails (AUTH-Q2).
  await expect(signInTitle).toBeVisible();
  await expect(emailInput).toBeVisible();
  await expect(passwordInput).toHaveAttribute('type', 'password');
  await expect(submitButton).toBeVisible();
  await expect(
    page.getByRole('heading', { name: messages.signIn.sampleUsersTitle }),
  ).toBeVisible();
  for (const user of sampleUsers) {
    await expect(page.getByRole('button', { name: user.email })).toBeVisible();
  }
  await page.getByRole('button', { name: chosenUser.email }).click();
  await expect(emailInput).toHaveValue(chosenUser.email);

  // A wrong password and an unknown email show the same message and keep the
  // form.
  await passwordInput.fill('not-the-password');
  await submitButton.click();
  await expect(alert).toContainText(messages.signIn.invalidCredentials);
  const wrongPasswordMessage = await alert.textContent();
  await expect(signInTitle).toBeVisible();
  await expect(signOutButton).toBeHidden();

  await emailInput.fill('nobody@nowhere.example');
  await passwordInput.fill(DEMO_PASSWORD);
  await submitButton.click();
  await expect(alert).toContainText(messages.signIn.invalidCredentials);
  expect(await alert.textContent()).toBe(wrongPasswordMessage);
  await expect(signInTitle).toBeVisible();
  await expect(signOutButton).toBeHidden();

  // The right pair shows the user and their organization.
  await emailInput.fill(chosenUser.email);
  await passwordInput.fill(DEMO_PASSWORD);
  await submitButton.click();
  await expect(header).toContainText(chosenUser.name);
  await expect(header).toContainText(chosenOrganizationName);
  await expect(signOutButton).toBeVisible();
  await expect(signInTitle).toBeHidden();

  // After a reload, and on a page that does not exist.
  await page.reload();
  await expect(header).toContainText(chosenUser.name);
  await expect(header).toContainText(chosenOrganizationName);
  await page.goto('/no-such-page');
  await expect(
    page.getByRole('heading', { name: messages.notFound.title }),
  ).toBeVisible();
  await expect(header).toContainText(chosenUser.name);
  await expect(header).toContainText(chosenOrganizationName);

  // Signing out shows the form again, also after a reload.
  await signOutButton.click();
  await expect(signInTitle).toBeVisible();
  await page.reload();
  await expect(signInTitle).toBeVisible();
  await expect(signOutButton).toBeHidden();
});
