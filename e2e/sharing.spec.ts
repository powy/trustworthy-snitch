import { expect, test, type Locator, type Page } from '@playwright/test';
import { dueLabelOf } from '../web/src/features/items/meeting-items.ts';
import { formatMeetingDate } from '../web/src/features/meetings/format.ts';
import { messages } from '../web/src/messages/fr.ts';
import {
  readRecordedExtraction,
  readSampleMeetings,
  readSampleUsers,
  type SampleMeeting,
  type SampleUser,
} from './sample-data.ts';

async function choose(page: Page, userName: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: userName }).click();
  await expect(page.getByRole('banner')).toContainText(userName);
}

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

async function openSharedWithMe(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: messages.nav.label })
    .getByRole('link', { name: messages.nav.sharedWithMe })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: messages.sharing.title }),
  ).toBeVisible();
}

function buttonNamed(scope: Page | Locator, name: string): Locator {
  return scope.getByRole('button', { name, exact: true });
}

// The journeys run after the extraction journey, which extracts the meeting
// whose recorded result fails first and retries it to done (the items journey
// relies on it in the same way).
test('SHARE-R12, SHARE-R13, SHARE-R14: a participant shares an item with a colleague outside the meeting and another with a participant; the colleague reads the first on "Partagé avec moi" without the transcript, the participant gets a link to the meeting, and finds their open actions on "Mes actions"', async ({
  page,
}) => {
  const users = readSampleUsers();
  const meetings = readSampleMeetings();
  const userOf = (userId: string): SampleUser => {
    const user = users.find(({ id }) => id === userId);
    if (user === undefined) {
      throw new Error(`the sample has no user ${userId}`);
    }
    return user;
  };
  const meeting = meetings.find(
    (candidate) => readRecordedExtraction(candidate.id)?.failsFirstAttempt,
  );
  if (meeting === undefined) {
    throw new Error('the sample lacks a meeting whose extraction fails first');
  }
  const owner = userOf(meeting.ownerId);
  const sharerId =
    meeting.participantIds.find((userId) => userId !== owner.id) ?? owner.id;
  const sharer = userOf(sharerId);
  const colleagueOutside = users.find(
    (user) =>
      user.organizationId === owner.organizationId &&
      !meeting.participantIds.includes(user.id) &&
      !meeting.sharedWith.includes(user.id) &&
      user.id !== sharer.id,
  );
  const participantRecipient = meeting.participantIds
    .map(userOf)
    .find((participant) => participant.id !== sharer.id);
  const recordedItems = readRecordedExtraction(meeting.id)?.items ?? [];
  const [itemShared, itemSharedWithParticipant] = recordedItems;
  if (
    colleagueOutside === undefined ||
    participantRecipient === undefined ||
    itemShared === undefined ||
    itemSharedWithParticipant === undefined
  ) {
    throw new Error('the sample lacks a user or an item for this journey');
  }
  // The recorded actions with a deadline that the participant recipient owns,
  // soonest first.
  const recipientActions = recordedItems
    .filter(
      (item) =>
        item.type === 'action' &&
        item.owner === participantRecipient.name &&
        item.dueDate !== null,
    )
    .sort((first, second) =>
      (first.dueDate ?? '').localeCompare(second.dueDate ?? ''),
    );
  if (new Set(recipientActions.map((item) => item.dueDate)).size < 2) {
    throw new Error(
      'the sample lacks two actions with distinct deadlines owned by the participant recipient',
    );
  }
  const itemLists = page
    .getByRole('list', { name: messages.items.actions, exact: true })
    .or(
      page.getByRole('list', { name: messages.items.decisions, exact: true }),
    );
  const meetingItemRowOf = (text: string): Locator =>
    itemLists.getByRole('listitem').filter({ hasText: text });
  const sharedList = page.getByRole('list', {
    name: messages.sharing.title,
    exact: true,
  });
  const sharedRowOf = (text: string): Locator =>
    sharedList.getByRole('listitem').filter({ hasText: text });
  const openMeetingLink = page.getByRole('link', {
    name: messages.sharing.openMeeting,
    exact: true,
  });

  // 1. The sharer shares one item with a colleague outside the meeting and
  // another with a participant; the picker never offers the sharer.
  await choose(page, sharer.name);
  await openMeeting(page, meeting);
  await expect(meetingItemRowOf(itemShared.text)).toBeVisible();

  const sharedRow = meetingItemRowOf(itemShared.text);
  await buttonNamed(sharedRow, messages.sharing.share).click();
  const picker = sharedRow.getByRole('combobox', {
    name: messages.sharing.recipientLabel,
  });
  await expect(picker.getByRole('option', { name: sharer.name })).toHaveCount(
    0,
  );
  await expect(
    buttonNamed(sharedRow, messages.sharing.confirmShare),
  ).toBeDisabled();
  await picker.selectOption({ label: colleagueOutside.name });
  await buttonNamed(sharedRow, messages.sharing.confirmShare).click();
  await expect(sharedRow).toContainText(
    `${messages.sharing.sharedWith} ${colleagueOutside.name}`,
  );

  const rowForParticipant = meetingItemRowOf(itemSharedWithParticipant.text);
  await buttonNamed(rowForParticipant, messages.sharing.share).click();
  await rowForParticipant
    .getByRole('combobox', { name: messages.sharing.recipientLabel })
    .selectOption({ label: participantRecipient.name });
  await buttonNamed(rowForParticipant, messages.sharing.confirmShare).click();
  await expect(rowForParticipant).toContainText(
    `${messages.sharing.sharedWith} ${participantRecipient.name}`,
  );

  // 2. The colleague outside the meeting reads the first item, with the
  // meeting's title and date, the sharer, and no way to the transcript.
  await switchUser(page, colleagueOutside.name);
  await openSharedWithMe(page);
  const rowOfColleague = sharedRowOf(itemShared.text);
  await expect(rowOfColleague).toBeVisible();
  await expect(rowOfColleague).toContainText(
    messages.items.type[itemShared.type],
  );
  await expect(rowOfColleague).toContainText(meeting.title);
  await expect(rowOfColleague).toContainText(
    formatMeetingDate(meeting.startedAt),
  );
  await expect(rowOfColleague).toContainText(
    messages.sharing.sharedBy(sharer.name),
  );
  await expect(rowOfColleague).toContainText(
    messages.sharing.noTranscriptAccess,
  );
  // The recipient sees whether the item was validated, rejected or neither.
  await expect(
    rowOfColleague
      .getByText(messages.items.toValidate)
      .or(rowOfColleague.getByText(messages.items.validated))
      .or(rowOfColleague.getByText(messages.items.rejected)),
  ).toBeVisible();
  await expect(openMeetingLink).toHaveCount(0);
  await expect(sharedRowOf(itemSharedWithParticipant.text)).toHaveCount(0);

  // 3. The participant who received the second item gets a link to the meeting.
  await switchUser(page, participantRecipient.name);
  await openSharedWithMe(page);
  const rowOfParticipant = sharedRowOf(itemSharedWithParticipant.text);
  await expect(rowOfParticipant).toBeVisible();
  await expect(rowOfParticipant).toContainText(
    messages.sharing.sharedBy(sharer.name),
  );
  if (itemSharedWithParticipant.type === 'action') {
    await expect(rowOfParticipant).toContainText(
      dueLabelOf({
        dueDate: itemSharedWithParticipant.dueDate,
        dueText: itemSharedWithParticipant.dueText,
      }),
    );
  }
  await expect(sharedRowOf(itemShared.text)).toHaveCount(0);
  await expect(
    rowOfParticipant.getByText(messages.sharing.noTranscriptAccess),
  ).toHaveCount(0);
  await rowOfParticipant
    .getByRole('link', { name: messages.sharing.openMeeting, exact: true })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: meeting.title }),
  ).toBeVisible();

  // 4. The participant recipient, who owns some of the meeting's actions,
  // finds them on "Mes actions": soonest deadline first, with the meeting and
  // a link to it, and no sharer for an action of their own meeting.
  await page
    .getByRole('navigation', { name: messages.nav.label })
    .getByRole('link', { name: messages.nav.myActions })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: messages.myActions.title }),
  ).toBeVisible();
  const myActionsList = page.getByRole('list', {
    name: messages.myActions.title,
    exact: true,
  });
  for (const action of recipientActions) {
    const row = myActionsList
      .getByRole('listitem')
      .filter({ hasText: action.text });
    await expect(row).toBeVisible();
    await expect(row).toContainText(dueLabelOf(action));
    // Nobody validated these actions: the page says so.
    await expect(row).toContainText(messages.items.toValidate);
    await expect(row).toContainText(meeting.title);
    await expect(row).toContainText(formatMeetingDate(meeting.startedAt));
    await expect(
      row.getByRole('link', {
        name: messages.sharing.openMeeting,
        exact: true,
      }),
    ).toBeVisible();
    await expect(row).not.toContainText(messages.sharing.sharedBy(sharer.name));
  }
  const rowTexts = await myActionsList.getByRole('listitem').allInnerTexts();
  const positionOf = (text: string): number =>
    rowTexts.findIndex((rowText) => rowText.includes(text));
  for (const [index, earlier] of recipientActions.entries()) {
    for (const later of recipientActions.slice(index + 1)) {
      if (later.dueDate !== earlier.dueDate) {
        expect(positionOf(earlier.text), earlier.text).toBeGreaterThanOrEqual(
          0,
        );
        expect(positionOf(earlier.text), earlier.text).toBeLessThan(
          positionOf(later.text),
        );
      }
    }
  }
});
