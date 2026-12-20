import { expect, type Page } from '@playwright/test';
import { messages } from '../web/src/messages/fr.ts';

// The password every sample user has (AUTH-R1): the same for all, because
// every user is fictional.
export const DEMO_PASSWORD = 'demo-password';

type SignInUser = { name: string; email: string };

// Signs in through the form of the first page, and waits for the header to
// show the user.
export async function signIn(page: Page, user: SignInUser): Promise<void> {
  await page.goto('/');
  await page.getByLabel(messages.signIn.email).fill(user.email);
  await page.getByLabel(messages.signIn.password).fill(DEMO_PASSWORD);
  await page
    .getByRole('button', { name: messages.signIn.submit, exact: true })
    .click();
  await expect(page.getByRole('banner')).toContainText(user.name);
}

// Ends the current session through the interface, then signs in as another
// user.
export async function switchUser(page: Page, user: SignInUser): Promise<void> {
  await page
    .getByRole('banner')
    .getByRole('button', { name: messages.currentUser.signOut })
    .click();
  await expect(
    page.getByRole('heading', { name: messages.signIn.title }),
  ).toBeVisible();
  await signIn(page, user);
}
