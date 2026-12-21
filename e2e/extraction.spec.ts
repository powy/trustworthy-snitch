import { expect, test, type Page } from '@playwright/test';
import { dueLabelOf } from '../web/src/features/items/meeting-items.ts';
import { messages } from '../web/src/messages/fr.ts';
import {
  readRecordedExtraction,
  readSampleMeetings,
  readSampleUsers,
  type RecordedItem,
  type SampleMeeting,
  type SampleUser,
} from './sample-data.ts';

// A run lasts about 3 seconds here and the page reads its state every 2: the
// end shows about 4 seconds after the click, too close to the default 5 on a
// slow machine. The journey runs three of them.
const EXTRACTION_TIMEOUT_MS = 20_000;
const JOURNEY_TIMEOUT_MS = 90_000;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function anyOf(texts: readonly string[]): RegExp {
  return new RegExp(texts.map(escapeRegExp).join('|'));
}

async function choose(page: Page, userName: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: userName }).click();
  await expect(page.getByRole('banner')).toContainText(userName);
}

// Ends the current session through the interface, then chooses another user.
async function switchUser(page: Page, userName: string): Promise<void> {
  await page
    .getByRole('banner')
    .getByRole('button', { name: messages.currentUser.changeUser })
    .click();
  // The selector's title first: a meeting page also has buttons named after
  // its speakers, and it stays on screen until the session has ended.
  await expect(
    page.getByRole('heading', { name: messages.userSelector.title }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: userName })).toBeVisible();
  await choose(page, userName);
}

async function openMeeting(page: Page, meeting: SampleMeeting): Promise<void> {
  await page.getByRole('link', { name: meeting.title, exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: meeting.title }),
  ).toBeVisible();
}

test('EXT-R22, EXT-R23, EXT-R24, EXT-R25, EXT-R26: a member starts an extraction, sees it fail and retries, follows it to the end without a reload, reads its actions and decisions, sees an empty result, and a user outside the organization has none of it', async ({
  page,
}) => {
  test.setTimeout(JOURNEY_TIMEOUT_MS);
  const users = readSampleUsers();
  const meetings = readSampleMeetings();
  const userNamed = (userId: string): SampleUser => {
    const user = users.find(({ id }) => id === userId);
    if (user === undefined) {
      throw new Error(`the sample has no user ${userId}`);
    }
    return user;
  };
  const failingMeeting = meetings.find(
    (meeting) => readRecordedExtraction(meeting.id)?.failsFirstAttempt === true,
  );
  const emptyMeeting = meetings.find((meeting) => {
    const recorded = readRecordedExtraction(meeting.id);
    return (
      recorded !== null &&
      !recorded.failsFirstAttempt &&
      recorded.items.length === 0
    );
  });
  if (failingMeeting === undefined || emptyMeeting === undefined) {
    throw new Error('the sample lacks a meeting for each case of the journey');
  }
  const failingOwner = userNamed(failingMeeting.ownerId);
  const emptyOwner = userNamed(emptyMeeting.ownerId);
  const outsideRecipient = users.find(
    (user) =>
      failingMeeting.sharedWith.includes(user.id) &&
      user.organizationId !== failingOwner.organizationId,
  );
  if (outsideRecipient === undefined) {
    throw new Error('the first meeting is shared with nobody outside');
  }
  const recordedItems = readRecordedExtraction(failingMeeting.id)?.items ?? [];
  const recordedActions = recordedItems.filter(({ type }) => type === 'action');
  const recordedDecisions = recordedItems.filter(
    ({ type }) => type === 'decision',
  );

  const startButton = page.getByRole('button', {
    name: messages.extraction.start,
    exact: true,
  });
  const retryButton = page.getByRole('button', {
    name: messages.extraction.retry,
    exact: true,
  });
  const sectionTitle = page.getByRole('heading', {
    name: messages.extraction.title,
  });
  const statusOf = (labels: readonly string[]) =>
    page.getByRole('status').filter({ hasText: anyOf(labels) });
  const inProgress = statusOf([
    messages.extraction.status.pending,
    messages.extraction.status.running,
  ]);
  const actionsList = page.getByRole('list', {
    name: messages.items.actions,
    exact: true,
  });
  const decisionsList = page.getByRole('list', {
    name: messages.items.decisions,
    exact: true,
  });
  const checkItems = async (
    list: ReturnType<Page['getByRole']>,
    recorded: readonly RecordedItem[],
  ): Promise<void> => {
    await expect(list.getByRole('listitem')).toHaveCount(recorded.length);
    for (const item of recorded) {
      const row = list.getByRole('listitem').filter({ hasText: item.text });
      await expect(row).toContainText(messages.items.owner);
      await expect(row).toContainText(item.owner ?? failingOwner.name);
      if (item.type === 'action') {
        await expect(row).toContainText(messages.items.dueDate);
        await expect(row).toContainText(dueLabelOf(item));
      }
    }
  };

  // 1. A meeting with no extraction yet.
  await choose(page, failingOwner.name);
  await openMeeting(page, failingMeeting);
  await expect(page.getByText(messages.extraction.notStarted)).toBeVisible();
  await expect(startButton).toBeVisible();
  await expect(actionsList).toHaveCount(0);

  // 2. The first attempt fails, with its message and a retry button.
  await startButton.click();
  await expect(inProgress).toBeVisible();
  await expect(statusOf([messages.extraction.status.failed])).toBeVisible({
    timeout: EXTRACTION_TIMEOUT_MS,
  });
  await expect(
    page.getByText(messages.extraction.errors.simulated_failure),
  ).toBeVisible();
  await expect(retryButton).toBeVisible();
  await expect(startButton).toHaveCount(0);
  await expect(actionsList).toHaveCount(0);

  // 3. The retry runs while the user leaves and comes back; the result shows
  // without a reload.
  await retryButton.click();
  await expect(inProgress).toBeVisible();
  await page.getByRole('link', { name: messages.meeting.backToList }).click();
  await openMeeting(page, failingMeeting);
  await expect(
    statusOf([
      messages.extraction.status.pending,
      messages.extraction.status.running,
      messages.extraction.status.done,
    ]),
  ).toBeVisible();
  await expect(statusOf([messages.extraction.status.done])).toBeVisible({
    timeout: EXTRACTION_TIMEOUT_MS,
  });
  await expect(page.getByText(messages.extraction.nothingDetected)).toHaveCount(
    0,
  );
  await checkItems(actionsList, recordedActions);
  await checkItems(decisionsList, recordedDecisions);
  await expect(page.getByText(messages.extraction.alreadyUpToDate)).toHaveCount(
    0,
  );

  // EXT-D11: starting again on a finished run reuses its result, and the page
  // says so.
  await startButton.click();
  await expect(
    page.getByText(messages.extraction.alreadyUpToDate),
  ).toBeVisible();
  await expect(statusOf([messages.extraction.status.done])).toBeVisible();
  await checkItems(actionsList, recordedActions);
  await checkItems(decisionsList, recordedDecisions);

  // 4. A meeting whose result holds no item is "nothing detected", not a failure.
  await switchUser(page, emptyOwner.name);
  await openMeeting(page, emptyMeeting);
  await startButton.click();
  await expect(statusOf([messages.extraction.status.done])).toBeVisible({
    timeout: EXTRACTION_TIMEOUT_MS,
  });
  await expect(
    page.getByText(messages.extraction.nothingDetected),
  ).toBeVisible();
  await expect(statusOf([messages.extraction.status.failed])).toHaveCount(0);
  await expect(retryButton).toHaveCount(0);
  for (const errorMessage of Object.values(messages.extraction.errors)) {
    await expect(page.getByText(errorMessage)).toHaveCount(0);
  }
  await expect(actionsList).toHaveCount(0);

  // 5. A user outside the organization sees the meeting without extraction.
  await switchUser(page, outsideRecipient.name);
  await openMeeting(page, failingMeeting);
  await expect(page.getByRole('note')).toContainText(
    messages.meeting.outsideNotice,
  );
  await expect(startButton).toHaveCount(0);
  await expect(sectionTitle).toHaveCount(0);
  await expect(actionsList).toHaveCount(0);
});
