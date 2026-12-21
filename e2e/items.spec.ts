import { expect, test, type Locator, type Page } from '@playwright/test';
import { formatTurnTime } from '../web/src/lib/format-turn-time.ts';
import { dueLabelOf } from '../web/src/features/items/meeting-items.ts';
import { messages } from '../web/src/messages/fr.ts';
import {
  readRecordedExtraction,
  readSampleMeetings,
  readSampleTranscript,
  readSampleUsers,
  type RecordedItem,
  type SampleMeeting,
  type SampleUser,
} from './sample-data.ts';

// Text typed by the journey: it is not in the sample data.
const CORRECTED_TEXT = 'Texte corrigé pendant la relecture du compte rendu';
const EDITED_DUE_DATE = '2031-07-15';
const EDITED_DUE_TEXT = 'avant la fin de l’été';
const ADDED_DUE_DATE = '2032-01-20';
const ADDED_ACTION_TEXT = 'Rincer les fûts avant la mise en bouteille';
const ADDED_DECISION_TEXT = 'Garder les étiquettes en papier recyclé';
const ADDED_OWNER_NAME = 'Gaëtan Invité';
const EXTRACTION_TIMEOUT_MS = 20_000;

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

function buttonNamed(scope: Page | Locator, name: string): Locator {
  return scope.getByRole('button', { name, exact: true });
}

test('ITEM-R8, ITEM-R9, ITEM-R14, ITEM-R15, ITEM-R16, ITEM-R17, ITEM-R18, ITEM-R19, ITEM-R20, ITEM-R21: a member reads the items with their marks and source lines, corrects one, validates one, rejects one and shows the rejected ones, changes the deadline and the status of an action, adds an action and a decision by hand, and a user outside the organization has none of it', async ({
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
  // The meeting whose recorded result does not fail and holds items without
  // an owner (the meeting's owner is chosen by default for them).
  const meeting = meetings.find((candidate) => {
    const recorded = readRecordedExtraction(candidate.id);
    return (
      recorded !== null &&
      !recorded.failsFirstAttempt &&
      recorded.items.some(({ owner }) => owner === null)
    );
  });
  if (meeting === undefined) {
    throw new Error('the sample lacks a meeting for this journey');
  }
  const owner = userOf(meeting.ownerId);
  const colleague = users.find(
    (user) =>
      user.organizationId === owner.organizationId && user.id !== owner.id,
  );
  // The journeys run after the extraction journey, which extracts the meeting
  // shared with a user of another organization.
  const sharedMeeting = meetings.find((candidate) =>
    candidate.sharedWith.some(
      (userId) =>
        userOf(userId).organizationId !==
        userOf(candidate.ownerId).organizationId,
    ),
  );
  if (colleague === undefined || sharedMeeting === undefined) {
    throw new Error('the sample lacks a colleague or a meeting shared outside');
  }
  const outsideRecipient = userOf(
    sharedMeeting.sharedWith.find(
      (userId) =>
        userOf(userId).organizationId !==
        userOf(sharedMeeting.ownerId).organizationId,
    ) ?? '',
  );
  const recordedItems = readRecordedExtraction(meeting.id)?.items ?? [];
  const turns = readSampleTranscript(meeting.id);
  const defaultOwnerItems = recordedItems.filter(({ owner }) => owner === null);
  const namedOwnerItems = recordedItems.filter(({ owner }) => owner !== null);
  const [itemToCorrect] = defaultOwnerItems;
  const [itemToValidate, itemToReject] = namedOwnerItems;
  const itemWithSeveralTurns = recordedItems
    .filter(({ sourceTurns }) => sourceTurns.length >= 2)
    .reduce<RecordedItem | undefined>(
      (farthest, item) =>
        farthest === undefined ||
        Math.max(...item.sourceTurns) > Math.max(...farthest.sourceTurns)
          ? item
          : farthest,
      undefined,
    );
  // An action none of the other steps touches: its deadline and status change.
  const actionToEdit = recordedItems.find(
    (item) =>
      item.type === 'action' &&
      item !== itemToCorrect &&
      item !== itemToValidate &&
      item !== itemToReject,
  );
  if (
    itemToCorrect === undefined ||
    itemToValidate === undefined ||
    itemToReject === undefined ||
    itemWithSeveralTurns === undefined ||
    actionToEdit === undefined
  ) {
    throw new Error('the recorded result lacks an item for each step');
  }
  if (
    recordedItems.some(({ dueDate }) =>
      [EDITED_DUE_DATE, ADDED_DUE_DATE].includes(dueDate ?? ''),
    )
  ) {
    throw new Error('the dates typed by the journey are in the sample data');
  }
  const turnAt = (index: number) => {
    const turn = turns[index];
    if (turn === undefined) {
      throw new Error(`the transcript has no turn ${index}`);
    }
    return turn;
  };

  // The rows are looked for in the item lists only: a transcript turn may
  // quote an item's text.
  const itemLists = page
    .getByRole('list', { name: messages.items.actions, exact: true })
    .or(
      page.getByRole('list', { name: messages.items.decisions, exact: true }),
    );
  const rowOf = (item: RecordedItem | string): Locator =>
    itemLists
      .getByRole('listitem')
      .filter({ hasText: typeof item === 'string' ? item : item.text });
  const transcript = page.getByRole('list', {
    name: messages.meeting.transcript,
    exact: true,
  });
  const showRejected = page.getByRole('checkbox', {
    name: messages.items.showRejected,
  });
  const statusDone = page
    .getByRole('status')
    .filter({ hasText: messages.extraction.status.done });
  const controlNames = [
    messages.items.validate,
    messages.items.reject,
    messages.items.edit,
  ];

  // 1. A member starts the extraction and reads every item with its marks.
  await choose(page, owner.name);
  await openMeeting(page, meeting);
  await buttonNamed(page, messages.extraction.start).click();
  await expect(statusDone).toBeVisible({ timeout: EXTRACTION_TIMEOUT_MS });
  for (const item of recordedItems) {
    const row = rowOf(item);
    await expect(row).toContainText(messages.items.toValidate);
    await expect(row).toContainText(messages.items.origin.machine);
    if (item.owner === null) {
      await expect(row).toContainText(messages.items.defaultOwner);
      await expect(row).toContainText(owner.name);
    } else {
      await expect(row).not.toContainText(messages.items.defaultOwner);
    }
  }

  // 2. Choosing a source turn highlights it in the transcript and brings it in view.
  const lastTurn = turnAt(Math.max(...itemWithSeveralTurns.sourceTurns));
  const firstTurn = turnAt(Math.min(...itemWithSeveralTurns.sourceTurns));
  const sources = rowOf(itemWithSeveralTurns).getByRole('group', {
    name: messages.items.sources,
  });
  const sourceButtonOf = (turn: { speaker: string; startSeconds: number }) =>
    buttonNamed(
      sources,
      messages.items.sourceTurn(
        turn.speaker,
        formatTurnTime(turn.startSeconds),
      ),
    );
  await sourceButtonOf(lastTurn).click();
  const lastTurnItem = transcript.getByRole('listitem').nth(lastTurn.index);
  await expect(lastTurnItem).toHaveAttribute('aria-current', 'true');
  await expect(lastTurnItem).toBeInViewport();
  // Choosing the same turn again brings it back in view.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(lastTurnItem).not.toBeInViewport();
  await sourceButtonOf(lastTurn).click();
  await expect(lastTurnItem).toBeInViewport();
  await sourceButtonOf(firstTurn).click();
  const firstTurnItem = transcript.getByRole('listitem').nth(firstTurn.index);
  await expect(firstTurnItem).toHaveAttribute('aria-current', 'true');
  await expect(firstTurnItem).toBeInViewport();
  await expect(lastTurnItem).not.toHaveAttribute('aria-current', 'true');

  // 3. Correcting the text and the owner shows at once, without the default mark.
  await buttonNamed(rowOf(itemToCorrect), messages.items.edit).click();
  await page
    .getByRole('textbox', { name: messages.items.textLabel, exact: true })
    .fill(CORRECTED_TEXT);
  await page
    // The label wraps the options, so its name is longer than the text.
    .getByRole('combobox', { name: messages.items.ownerLabel })
    .selectOption({ label: colleague.name });
  await buttonNamed(page, messages.items.save).click();
  const correctedRow = rowOf(CORRECTED_TEXT);
  await expect(correctedRow).toBeVisible();
  await expect(correctedRow).toContainText(colleague.name);
  await expect(correctedRow).not.toContainText(messages.items.defaultOwner);
  await expect(correctedRow).toContainText(messages.items.toValidate);
  await expect(rowOf(itemToCorrect)).toHaveCount(0);

  // 4. Validating removes the "to validate" mark and the button.
  const rowToValidate = rowOf(itemToValidate);
  await buttonNamed(rowToValidate, messages.items.validate).click();
  await expect(rowToValidate).toContainText(messages.items.validated);
  await expect(rowToValidate).not.toContainText(messages.items.toValidate);
  await expect(buttonNamed(rowToValidate, messages.items.validate)).toHaveCount(
    0,
  );

  // 5. Rejecting hides the item until the control shows the rejected ones.
  await buttonNamed(rowOf(itemToReject), messages.items.reject).click();
  await expect(rowOf(itemToReject)).toHaveCount(0);
  await expect(showRejected).not.toBeChecked();
  await showRejected.check();
  const rejectedRow = rowOf(itemToReject);
  await expect(rejectedRow).toBeVisible();
  await expect(rejectedRow).toContainText(messages.items.rejected);
  await expect(buttonNamed(rejectedRow, messages.items.reject)).toHaveCount(0);
  await showRejected.uncheck();
  await expect(rowOf(itemToReject)).toHaveCount(0);

  // 6. The deadline and the status of an action are corrected.
  const dueLabelAfterEdit = dueLabelOf({
    dueDate: EDITED_DUE_DATE,
    dueText: EDITED_DUE_TEXT,
  });
  await buttonNamed(rowOf(actionToEdit), messages.items.edit).click();
  await page
    .getByRole('textbox', { name: messages.items.dueTextLabel, exact: true })
    .fill(EDITED_DUE_TEXT);
  await page.getByLabel(messages.items.dueDateLabel).fill(EDITED_DUE_DATE);
  await page
    .getByRole('combobox', { name: messages.items.statusLabel })
    .selectOption({ label: messages.items.actionStatus.done });
  await buttonNamed(page, messages.items.save).click();
  const editedRow = rowOf(actionToEdit);
  await expect(editedRow).toContainText(dueLabelAfterEdit);
  await expect(editedRow).toContainText(
    `${messages.items.status} ${messages.items.actionStatus.done}`,
  );

  // 7. An action is added by hand, with a colleague as owner and a date.
  await buttonNamed(page, messages.items.add).click();
  await page
    .getByRole('combobox', { name: messages.items.typeLabel })
    .selectOption({ label: messages.items.type.action });
  await page
    .getByRole('textbox', { name: messages.items.textLabel, exact: true })
    .fill(ADDED_ACTION_TEXT);
  await page
    .getByRole('combobox', { name: messages.items.ownerLabel })
    .selectOption({ label: colleague.name });
  await page.getByLabel(messages.items.dueDateLabel).fill(ADDED_DUE_DATE);
  await buttonNamed(page, messages.items.save).click();
  const addedRow = rowOf(ADDED_ACTION_TEXT);
  await expect(addedRow).toBeVisible();
  await expect(addedRow).toContainText(colleague.name);
  await expect(addedRow).toContainText(messages.items.validated);
  await expect(addedRow).toContainText(messages.items.origin.human);
  await expect(addedRow).toContainText(
    `${messages.items.status} ${messages.items.actionStatus.open}`,
  );
  await expect(addedRow).toContainText(
    dueLabelOf({ dueDate: ADDED_DUE_DATE, dueText: null }),
  );

  // 8. A decision is added by hand with a free name.
  await buttonNamed(page, messages.items.add).click();
  await page
    .getByRole('combobox', { name: messages.items.typeLabel })
    .selectOption({ label: messages.items.type.decision });
  await page
    .getByRole('textbox', { name: messages.items.textLabel, exact: true })
    .fill(ADDED_DECISION_TEXT);
  await page
    .getByRole('combobox', { name: messages.items.ownerLabel })
    .selectOption({ label: messages.items.otherName });
  await page
    .getByRole('textbox', {
      name: messages.items.otherNameLabel,
      exact: true,
    })
    .fill(ADDED_OWNER_NAME);
  await buttonNamed(page, messages.items.save).click();
  const addedDecisionRow = page
    .getByRole('list', { name: messages.items.decisions, exact: true })
    .getByRole('listitem')
    .filter({ hasText: ADDED_DECISION_TEXT });
  await expect(addedDecisionRow).toBeVisible();
  await expect(addedDecisionRow).toContainText(messages.items.origin.human);
  await expect(addedDecisionRow).toContainText(ADDED_OWNER_NAME);

  // 9. A user outside the organization sees no item and no control.
  await switchUser(page, outsideRecipient.name);
  // The page must not even ask for items or extractions: the API would refuse
  // them, and a refusal alone would leave nothing to see either.
  const requestedPaths: string[] = [];
  page.on('request', (request) =>
    requestedPaths.push(new URL(request.url()).pathname),
  );
  await openMeeting(page, sharedMeeting);
  await expect(page.getByRole('note')).toContainText(
    messages.meeting.outsideNotice,
  );
  await expect(page.getByText(messages.meeting.transcript)).toBeVisible();
  expect(
    requestedPaths.filter((path) => /\/(items|extractions)/.test(path)),
  ).toEqual([]);
  await expect(page.getByRole('alert')).toHaveCount(0);
  for (const item of readRecordedExtraction(sharedMeeting.id)?.items ?? []) {
    await expect(itemLists.getByText(item.text)).toHaveCount(0);
  }
  for (const name of [...controlNames, messages.items.add]) {
    await expect(buttonNamed(page, name)).toHaveCount(0);
  }
  await expect(showRejected).toHaveCount(0);
  await expect(page.getByText(messages.items.toValidate)).toHaveCount(0);
});
