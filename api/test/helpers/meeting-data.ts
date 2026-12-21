import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Database } from '../../src/core/database/database.js';
import {
  meetingExternalParticipants,
  meetingParticipants,
  meetingShares,
  meetings,
  organizations,
  transcriptTurns,
  users,
} from '../../src/db/schema.js';
import type { DataFileContents } from './temp-data-dir.js';

function userOf(
  id: string,
  organizationId: string,
  name: string,
  role: 'admin' | 'member',
) {
  return {
    id,
    organization_id: organizationId,
    name,
    email: `${id}@meetings-test.example`,
    title: null,
    role,
  };
}

// Two invented organizations; each has an admin and members.
export const meetingDataFiles = {
  organizations: [
    { id: 'org-test-gamma', name: 'Brasserie Test Gamma', sector: 'Boissons' },
    { id: 'org-test-delta', name: 'Atelier Test Delta', sector: null },
  ],
  users: [
    userOf('user-test-g1', 'org-test-gamma', 'Gisèle Testeur', 'admin'),
    userOf('user-test-g2', 'org-test-gamma', 'Hugo Testeur', 'member'),
    userOf('user-test-g3', 'org-test-gamma', 'Ismaël Testeur', 'member'),
    userOf('user-test-g4', 'org-test-gamma', 'Jeanne Testeur', 'member'),
    userOf('user-test-g5', 'org-test-gamma', 'Kévin Testeur', 'member'),
    userOf('user-test-d1', 'org-test-delta', 'Irène Testeur', 'admin'),
    userOf('user-test-d2', 'org-test-delta', 'Léon Testeur', 'member'),
  ],
} satisfies DataFileContents;

export type MeetingFileEntry = Readonly<Record<string, unknown>>;

export function meetingEntry(
  fields: MeetingFileEntry & { id: string },
): MeetingFileEntry {
  return {
    organization_id: 'org-test-gamma',
    title: `Réunion ${fields.id}`,
    started_at: '2026-01-10T09:00:00Z',
    duration_minutes: 30,
    owner_id: 'user-test-g2',
    participant_ids: [],
    external_participants: [],
    shared_with: [],
    language: 'fr',
    source: 'assistant',
    transcript: `transcripts/${fields.id}.json`,
    ...fields,
  };
}

export function transcriptEntry(
  meetingSourceId: string,
  turns: readonly unknown[] = [
    { speaker: 'Hugo Testeur', start: 0, end: 5.5, text: 'Bonjour.' },
    { speaker: 'Speaker 1', start: 5.5, end: 12.25, text: 'Bonjour à vous.' },
  ],
) {
  return { meeting_id: meetingSourceId, turns };
}

export type MeetingFolderContents = Readonly<{
  meetings: readonly MeetingFileEntry[];
  // The transcript files by relative path: a string is written as it is.
  transcripts: Readonly<Record<string, unknown>>;
}>;

// Writes meetings.json and the transcript files into an existing data folder.
export async function writeMeetingFiles(
  directory: string,
  contents: MeetingFolderContents,
): Promise<void> {
  await writeFile(
    join(directory, 'meetings.json'),
    JSON.stringify(contents.meetings),
  );
  for (const [relativePath, transcript] of Object.entries(
    contents.transcripts,
  )) {
    const path = join(directory, relativePath);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(
      path,
      typeof transcript === 'string' ? transcript : JSON.stringify(transcript),
    );
  }
}

// The three meetings of the list tests (gamma: two, delta: one), most recent
// last in time so that the order of the list is not the order of the file.
export const listedMeetingsContents: MeetingFolderContents = {
  meetings: [
    meetingEntry({
      id: 'meeting-test-a',
      started_at: '2026-01-10T09:00:00Z',
      owner_id: 'user-test-g2',
      participant_ids: ['user-test-g3'],
      shared_with: ['user-test-d2', 'user-test-g4'],
    }),
    meetingEntry({
      id: 'meeting-test-c',
      organization_id: 'org-test-delta',
      started_at: '2026-03-10T14:00:00+01:00',
      owner_id: 'user-test-d1',
      participant_ids: ['user-test-d1'],
      shared_with: ['user-test-g2'],
    }),
    meetingEntry({
      id: 'meeting-test-b',
      started_at: '2026-02-10T09:00:00Z',
      owner_id: 'user-test-g2',
      participant_ids: ['user-test-g2', 'user-test-g3'],
      shared_with: ['user-test-g3'],
    }),
  ],
  transcripts: {
    'transcripts/meeting-test-a.json': transcriptEntry('meeting-test-a'),
    'transcripts/meeting-test-b.json': transcriptEntry('meeting-test-b'),
    'transcripts/meeting-test-c.json': transcriptEntry('meeting-test-c'),
  },
};

export type LoadedMeeting = Readonly<{
  organizationSourceId: string;
  ownerSourceId: string;
  title: string;
  startedAt: Date;
  durationMinutes: number;
  languages: readonly string[];
  source: string;
  participantSourceIds: readonly string[];
  externalParticipants: ReadonlyArray<
    Readonly<{ name: string; company: string | null; title: string | null }>
  >;
  shareRecipientSourceIds: readonly string[];
  turns: ReadonlyArray<
    Readonly<{
      turnIndex: number;
      speaker: string;
      startSeconds: number;
      endSeconds: number;
      text: string;
    }>
  >;
}>;

// What the database holds, keyed by the source ids of the files: no test
// assumes a generated identifier.
export async function readLoadedMeetings(
  db: Database,
): Promise<ReadonlyMap<string, LoadedMeeting>> {
  const organizationRows = await db.select().from(organizations);
  const userRows = await db.select().from(users);
  const sourceIdOfUser = new Map(userRows.map((row) => [row.id, row.sourceId]));
  const sourceIdOfOrganization = new Map(
    organizationRows.map((row) => [row.id, row.sourceId]),
  );
  const participantRows = await db.select().from(meetingParticipants);
  const externalRows = await db.select().from(meetingExternalParticipants);
  const shareRows = await db.select().from(meetingShares);
  const turnRows = await db
    .select()
    .from(transcriptTurns)
    .orderBy(transcriptTurns.turnIndex);

  const sourceIdOf = (map: ReadonlyMap<string, string>, id: string) =>
    map.get(id) ?? `unknown-${id}`;
  const loaded = new Map<string, LoadedMeeting>();
  for (const meeting of await db.select().from(meetings)) {
    loaded.set(meeting.sourceId, {
      organizationSourceId: sourceIdOf(
        sourceIdOfOrganization,
        meeting.organizationId,
      ),
      ownerSourceId: sourceIdOf(sourceIdOfUser, meeting.ownerId),
      title: meeting.title,
      startedAt: meeting.startedAt,
      durationMinutes: meeting.durationMinutes,
      languages: meeting.languages,
      source: meeting.source,
      participantSourceIds: participantRows
        .filter((row) => row.meetingId === meeting.id)
        .map((row) => sourceIdOf(sourceIdOfUser, row.userId))
        .sort(),
      externalParticipants: externalRows
        .filter((row) => row.meetingId === meeting.id)
        .map((row) => ({
          name: row.name,
          company: row.company,
          title: row.title,
        }))
        .sort((first, second) => first.name.localeCompare(second.name)),
      shareRecipientSourceIds: shareRows
        .filter((row) => row.meetingId === meeting.id)
        .map((row) => sourceIdOf(sourceIdOfUser, row.userId))
        .sort(),
      turns: turnRows
        .filter((row) => row.meetingId === meeting.id)
        .map((row) => ({
          turnIndex: row.turnIndex,
          speaker: row.speaker,
          startSeconds: row.startSeconds,
          endSeconds: row.endSeconds,
          text: row.text,
        })),
    });
  }
  return loaded;
}

// Every row of the five meeting tables, for before/after comparisons.
export async function snapshotMeetingTables(db: Database) {
  return {
    meetings: (await db.select().from(meetings)).sort((first, second) =>
      first.sourceId.localeCompare(second.sourceId),
    ),
    participants: (await db.select().from(meetingParticipants)).sort(
      (first, second) =>
        `${first.meetingId}${first.userId}`.localeCompare(
          `${second.meetingId}${second.userId}`,
        ),
    ),
    externalParticipants: (
      await db.select().from(meetingExternalParticipants)
    ).sort((first, second) => first.id.localeCompare(second.id)),
    shares: (await db.select().from(meetingShares)).sort((first, second) =>
      `${first.meetingId}${first.userId}`.localeCompare(
        `${second.meetingId}${second.userId}`,
      ),
    ),
    turns: (await db.select().from(transcriptTurns)).sort((first, second) =>
      `${first.meetingId}${String(first.turnIndex).padStart(8, '0')}`.localeCompare(
        `${second.meetingId}${String(second.turnIndex).padStart(8, '0')}`,
      ),
    ),
  };
}

// The three meetings of the opening and isolation tests, on the users above:
// - open (gamma): owner g2 not listed, participant g3, two external
//   participants, shared with g4 (gamma) and d2 (delta), three turns with
//   fractional seconds;
// - private (gamma): owner g2 and g3, shared with nobody (g1 and g5 are not in it);
// - delta (delta): owner d1 only, shared with nobody.
export const openedMeetingsContents: MeetingFolderContents = {
  meetings: [
    meetingEntry({
      id: 'meeting-test-open',
      started_at: '2026-02-03T09:00:00Z',
      duration_minutes: 45,
      owner_id: 'user-test-g2',
      participant_ids: ['user-test-g3'],
      external_participants: [
        {
          name: 'Zoé Externe',
          company: 'Société Test Epsilon',
          title: 'Consultante',
        },
        { name: 'Albert Externe', company: null, title: null },
      ],
      shared_with: ['user-test-g4', 'user-test-d2'],
      language: 'fr, en',
      source: 'import',
    }),
    meetingEntry({
      id: 'meeting-test-private',
      started_at: '2026-02-04T09:00:00Z',
      owner_id: 'user-test-g2',
      participant_ids: ['user-test-g2', 'user-test-g3'],
    }),
    meetingEntry({
      id: 'meeting-test-delta',
      organization_id: 'org-test-delta',
      started_at: '2026-02-05T09:00:00Z',
      owner_id: 'user-test-d1',
      participant_ids: ['user-test-d1'],
    }),
  ],
  transcripts: {
    'transcripts/meeting-test-open.json': transcriptEntry('meeting-test-open', [
      { speaker: 'Hugo Testeur', start: 0, end: 4.5, text: 'Bonjour à tous.' },
      {
        speaker: 'Zoé Externe',
        start: 4.5,
        end: 9.25,
        text: 'Merci de nous recevoir.',
      },
      { speaker: 'Speaker 1', start: 9.25, end: 15, text: 'Commençons.' },
    ]),
    'transcripts/meeting-test-private.json': transcriptEntry(
      'meeting-test-private',
    ),
    'transcripts/meeting-test-delta.json':
      transcriptEntry('meeting-test-delta'),
  },
};
