import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, request, test, type Page } from '@playwright/test';
import { accessLabelOf } from '../web/src/features/meetings/access-label.ts';
import { formatDurationMinutes } from '../web/src/features/meetings/format.ts';
import { formatTurnTime } from '../web/src/lib/format-turn-time.ts';
import { messages } from '../web/src/messages/fr.ts';

// The journey reads every name and title from the sample data files: it never
// writes one.
type SampleOrganization = { id: string; name: string };
type SampleUser = { id: string; organizationId: string; name: string };
type SampleMeeting = {
  id: string;
  organizationId: string;
  title: string;
  durationMinutes: number;
  ownerId: string;
  participantIds: string[];
  sharedWith: string[];
  transcriptPath: string;
};
type SampleTurn = { speaker: string; start: number; text: string };

const sampleDataDir = join(__dirname, '..', 'sample-data');

function readJsonRecords(relativePath: string): Record<string, unknown>[] {
  const parsed: unknown = JSON.parse(
    readFileSync(join(sampleDataDir, relativePath), 'utf8'),
  );
  if (!Array.isArray(parsed)) {
    throw new Error(`${relativePath} is not a list`);
  }
  return parsed.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) {
      throw new Error(`${relativePath} holds an entry that is not an object`);
    }
    return Object.fromEntries(Object.entries(entry));
  });
}

function textField(record: Record<string, unknown>, field: string): string {
  const value = record[field];
  if (typeof value !== 'string') {
    throw new Error(`a sample entry has no text ${field}`);
  }
  return value;
}

function numberField(record: Record<string, unknown>, field: string): number {
  const value = record[field];
  if (typeof value !== 'number') {
    throw new Error(`a sample entry has no number ${field}`);
  }
  return value;
}

function textListField(
  record: Record<string, unknown>,
  field: string,
): string[] {
  const value = record[field];
  if (!Array.isArray(value)) {
    throw new Error(`a sample entry has no list ${field}`);
  }
  return value.map((item: unknown) => {
    if (typeof item !== 'string') {
      throw new Error(`a sample entry has a non-text item in ${field}`);
    }
    return item;
  });
}

function readSampleOrganizations(): SampleOrganization[] {
  return readJsonRecords('organizations.json').map((record) => ({
    id: textField(record, 'id'),
    name: textField(record, 'name'),
  }));
}

function readSampleUsers(): SampleUser[] {
  return readJsonRecords('users.json').map((record) => ({
    id: textField(record, 'id'),
    organizationId: textField(record, 'organization_id'),
    name: textField(record, 'name'),
  }));
}

function readSampleMeetings(): SampleMeeting[] {
  return readJsonRecords('meetings.json').map((record) => {
    const ownerId = textField(record, 'owner_id');
    return {
      id: textField(record, 'id'),
      organizationId: textField(record, 'organization_id'),
      title: textField(record, 'title'),
      durationMinutes: numberField(record, 'duration_minutes'),
      ownerId,
      // The owner is recorded as a participant even when the file omits them.
      participantIds: [
        ...new Set([ownerId, ...textListField(record, 'participant_ids')]),
      ],
      sharedWith: textListField(record, 'shared_with'),
      transcriptPath: textField(record, 'transcript'),
    };
  });
}

function readSampleTurns(meeting: SampleMeeting): SampleTurn[] {
  const parsed: unknown = JSON.parse(
    readFileSync(join(sampleDataDir, meeting.transcriptPath), 'utf8'),
  );
  if (typeof parsed !== 'object' || parsed === null || !('turns' in parsed)) {
    throw new Error(`${meeting.transcriptPath} has no turns`);
  }
  const turns: unknown = parsed.turns;
  if (!Array.isArray(turns)) {
    throw new Error(`${meeting.transcriptPath} has no list of turns`);
  }
  return turns.map((turn: unknown) => {
    if (typeof turn !== 'object' || turn === null) {
      throw new Error(`${meeting.transcriptPath} has a turn that is no object`);
    }
    const record = Object.fromEntries(Object.entries(turn));
    return {
      speaker: textField(record, 'speaker'),
      start: numberField(record, 'start'),
      text: textField(record, 'text'),
    };
  });
}

// The user of the sample's cross-organization share: a recipient of a meeting
// of another organization.
function findCrossOrganizationShare() {
  const users = readSampleUsers();
  for (const meeting of readSampleMeetings()) {
    const recipient = users.find(
      (user) =>
        meeting.sharedWith.includes(user.id) &&
        user.organizationId !== meeting.organizationId,
    );
    if (recipient !== undefined) {
      return { recipient, sharedMeeting: meeting };
    }
  }
  throw new Error('the sample has no cross-organization share');
}

async function choose(page: Page, userName: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: userName }).click();
  await expect(page.getByRole('banner')).toContainText(userName);
}

// The identifier a meeting has in the database, found through the API as one
// of its participants: the journey never assumes a generated identifier.
async function meetingIdOf(
  baseURL: string,
  asUserName: string,
  meetingTitle: string,
): Promise<string> {
  const context = await request.newContext({ baseURL });
  try {
    const usersResponse = await context.get('/api/users');
    const usersBody: unknown = await usersResponse.json();
    const userId = findIdByName(usersBody, 'users', asUserName);
    await context.post('/api/session', { data: { userId } });
    const meetingsResponse = await context.get('/api/meetings');
    const meetingsBody: unknown = await meetingsResponse.json();
    return findIdByName(meetingsBody, 'meetings', meetingTitle, 'title');
  } finally {
    await context.dispose();
  }
}

function findIdByName(
  body: unknown,
  listKey: string,
  value: string,
  field = 'name',
): string {
  const list =
    typeof body === 'object' && body !== null
      ? Object.fromEntries(Object.entries(body))[listKey]
      : undefined;
  if (!Array.isArray(list)) {
    throw new Error(`the API answered no ${listKey}`);
  }
  for (const entry of list) {
    if (typeof entry === 'object' && entry !== null) {
      const record = Object.fromEntries(Object.entries(entry));
      if (record[field] === value && typeof record.id === 'string') {
        return record.id;
      }
    }
  }
  throw new Error(`no ${listKey} entry with ${field} ${value}`);
}

test('MEET-R15, MEET-R17: a user sees their meetings, opens one with its transcript, opens a meeting of another organization, and cannot open the others', async ({
  page,
  baseURL,
}) => {
  if (baseURL === undefined) {
    throw new Error('the web base URL is not configured');
  }
  const organizations = readSampleOrganizations();
  const users = readSampleUsers();
  const meetings = readSampleMeetings();
  const { recipient, sharedMeeting } = findCrossOrganizationShare();
  const organizationNameOf = (organizationId: string): string => {
    const organization = organizations.find(({ id }) => id === organizationId);
    if (organization === undefined) {
      throw new Error(`the sample has no organization ${organizationId}`);
    }
    return organization.name;
  };
  const visibleMeetings = meetings.filter(
    (meeting) =>
      meeting.participantIds.includes(recipient.id) ||
      meeting.sharedWith.includes(recipient.id),
  );
  const ownMeeting = visibleMeetings.find((meeting) =>
    meeting.participantIds.includes(recipient.id),
  );
  const hiddenMeeting = meetings.find(
    (meeting) => !visibleMeetings.includes(meeting),
  );
  const hiddenMeetingParticipant = users.find(
    (user) => hiddenMeeting?.participantIds.includes(user.id) === true,
  );
  if (
    ownMeeting === undefined ||
    hiddenMeeting === undefined ||
    hiddenMeetingParticipant === undefined
  ) {
    throw new Error('the sample lacks a meeting for each case of the journey');
  }
  const outsideNotice = page.getByRole('note');
  const transcript = page.getByRole('list', {
    name: messages.meeting.transcript,
  });

  await choose(page, recipient.name);

  // The page lists exactly the user's meetings, each with its duration and why
  // it is visible.
  await expect(
    page.getByRole('heading', { name: messages.meetings.title }),
  ).toBeVisible();
  await expect(page.locator('a[href^="/meetings/"]')).toHaveCount(
    visibleMeetings.length,
  );
  for (const meeting of visibleMeetings) {
    const isOutside = meeting.organizationId !== recipient.organizationId;
    const row = page.getByRole('listitem').filter({
      has: page.getByRole('link', { name: meeting.title, exact: true }),
    });
    await expect(row).toBeVisible();
    await expect(row).toContainText(
      formatDurationMinutes(meeting.durationMinutes),
    );
    await expect(row).toContainText(
      accessLabelOf({
        access: isOutside ? 'outside' : 'member',
        accessReason: meeting.participantIds.includes(recipient.id)
          ? 'participant'
          : 'shared',
        organizationName: organizationNameOf(meeting.organizationId),
      }),
    );
  }

  // A meeting the user took part in: title, transcript, no outside notice.
  await page.getByRole('link', { name: ownMeeting.title, exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: ownMeeting.title }),
  ).toBeVisible();
  const ownTurns = readSampleTurns(ownMeeting);
  const firstOwnTurn = ownTurns[0];
  const lastOwnTurn = ownTurns[ownTurns.length - 1];
  if (firstOwnTurn === undefined || lastOwnTurn === undefined) {
    throw new Error('the sample transcript of the meeting has no turn');
  }
  await expect(transcript.getByRole('listitem')).toHaveCount(ownTurns.length);
  for (const turn of [firstOwnTurn, lastOwnTurn]) {
    const turnRow = transcript.getByRole('listitem').filter({
      hasText: turn.text,
    });
    await expect(turnRow).toContainText(turn.speaker);
    await expect(turnRow).toContainText(formatTurnTime(turn.start));
  }
  await expect(outsideNotice).toHaveCount(0);

  // The meeting shared by another organization: the notice and the transcript.
  await page.getByRole('link', { name: messages.meeting.backToList }).click();
  await page
    .getByRole('link', { name: sharedMeeting.title, exact: true })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: sharedMeeting.title }),
  ).toBeVisible();
  await expect(outsideNotice).toContainText(messages.meeting.outsideNotice);
  const sharedTurns = readSampleTurns(sharedMeeting);
  const firstSharedTurn = sharedTurns[0];
  if (firstSharedTurn === undefined) {
    throw new Error('the sample transcript of the shared meeting has no turn');
  }
  await expect(transcript.getByRole('listitem')).toHaveCount(
    sharedTurns.length,
  );
  await expect(transcript.getByRole('listitem').first()).toContainText(
    firstSharedTurn.text,
  );

  // A meeting the user may not see, by its URL.
  const hiddenMeetingId = await meetingIdOf(
    baseURL,
    hiddenMeetingParticipant.name,
    hiddenMeeting.title,
  );
  await page.goto(`/meetings/${hiddenMeetingId}`);
  await expect(page.getByText(messages.meeting.notFound)).toBeVisible();
  await expect(
    page.getByRole('link', { name: messages.meeting.backToList }),
  ).toBeVisible();
  await expect(page.getByText(hiddenMeeting.title)).toHaveCount(0);
});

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

// A meeting shared inside its own organization: its owner and a recipient who
// belongs to the same organization.
function findSameOrganizationShare() {
  const users = readSampleUsers();
  for (const meeting of readSampleMeetings()) {
    const owner = users.find((user) => user.id === meeting.ownerId);
    const recipient = users.find(
      (user) =>
        meeting.sharedWith.includes(user.id) &&
        user.organizationId === meeting.organizationId,
    );
    if (owner !== undefined && recipient !== undefined) {
      return { owner, recipient, sharedMeeting: meeting };
    }
  }
  throw new Error('the sample has no share inside an organization');
}

test('MEET-R16, MEET-R13: the owner sees who a meeting is shared with and revokes a share, a member who is not the owner cannot, and the recipient loses the meeting', async ({
  page,
  baseURL,
}) => {
  if (baseURL === undefined) {
    throw new Error('the web base URL is not configured');
  }
  const users = readSampleUsers();
  const userNamed = (userId: string): SampleUser => {
    const user = users.find(({ id }) => id === userId);
    if (user === undefined) {
      throw new Error(`the sample has no user ${userId}`);
    }
    return user;
  };
  const { recipient: outsideRecipient, sharedMeeting: outsideMeeting } =
    findCrossOrganizationShare();
  const outsideOwner = userNamed(outsideMeeting.ownerId);
  const otherMember = users.find(
    (user) =>
      user.id !== outsideOwner.id &&
      outsideMeeting.participantIds.includes(user.id) &&
      user.organizationId === outsideMeeting.organizationId,
  );
  const {
    owner: insideOwner,
    recipient: insideRecipient,
    sharedMeeting: insideMeeting,
  } = findSameOrganizationShare();
  if (otherMember === undefined) {
    throw new Error('the sample lacks a second member of the shared meeting');
  }
  const sharesList = page.getByRole('list', { name: messages.meeting.shares });
  const shareRowOf = (name: string) =>
    sharesList.getByRole('listitem').filter({ hasText: name });
  const revokeButtonOf = (name: string) =>
    page.getByRole('button', { name: messages.meeting.revokeShare(name) });

  // The owner of the cross-organization share: the mark and the revoke button
  // (not clicked: the first journey's data).
  await choose(page, outsideOwner.name);
  await page
    .getByRole('link', { name: outsideMeeting.title, exact: true })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: outsideMeeting.title }),
  ).toBeVisible();
  await expect(shareRowOf(outsideRecipient.name)).toContainText(
    messages.meeting.sharedOutsideOrganization,
  );
  await expect(revokeButtonOf(outsideRecipient.name)).toBeVisible();

  // A member of that organization who is not the owner sees the mark, and
  // cannot revoke.
  await switchUser(page, otherMember.name);
  await page
    .getByRole('link', { name: outsideMeeting.title, exact: true })
    .click();
  await expect(shareRowOf(outsideRecipient.name)).toContainText(
    messages.meeting.sharedOutsideOrganization,
  );
  await expect(
    page.getByRole('button', {
      name: messages.meeting.revokeShare(outsideRecipient.name),
    }),
  ).toHaveCount(0);

  // The owner of a share inside the organization: no mark; revoking, once
  // confirmed, removes the row.
  const insideMeetingId = await meetingIdOf(
    baseURL,
    insideOwner.name,
    insideMeeting.title,
  );
  await switchUser(page, insideOwner.name);
  await page
    .getByRole('link', { name: insideMeeting.title, exact: true })
    .click();
  await expect(shareRowOf(insideRecipient.name)).toBeVisible();
  await expect(shareRowOf(insideRecipient.name)).not.toContainText(
    messages.meeting.sharedOutsideOrganization,
  );
  let confirmation: string | undefined;
  page.once('dialog', (dialog) => {
    confirmation = dialog.message();
    void dialog.accept();
  });
  await revokeButtonOf(insideRecipient.name).click();
  await expect(shareRowOf(insideRecipient.name)).toHaveCount(0);
  expect(confirmation).toBe(
    messages.meeting.revokeShareConfirm(insideRecipient.name),
  );
  await expect(
    page.getByRole('heading', { level: 1, name: insideMeeting.title }),
  ).toBeVisible();

  // The recipient no longer has the meeting, by the list or by its URL.
  await switchUser(page, insideRecipient.name);
  await expect(
    page.getByRole('heading', { name: messages.meetings.title }),
  ).toBeVisible();
  // The heading renders before the list: wait for the meetings still visible,
  // so that the absence below is not the list still loading.
  const remainingMeetings = readSampleMeetings().filter(
    (meeting) =>
      meeting.id !== insideMeeting.id &&
      (meeting.participantIds.includes(insideRecipient.id) ||
        meeting.sharedWith.includes(insideRecipient.id)),
  );
  if (remainingMeetings.length === 0) {
    throw new Error('the sample leaves the recipient no other meeting');
  }
  await expect(page.locator('a[href^="/meetings/"]')).toHaveCount(
    remainingMeetings.length,
  );
  await expect(
    page.getByRole('link', { name: insideMeeting.title, exact: true }),
  ).toHaveCount(0);
  await page.goto(`/meetings/${insideMeetingId}`);
  await expect(page.getByText(messages.meeting.notFound)).toBeVisible();
});
