import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import {
  meetingParticipants,
  meetingShares,
  meetings,
  organizations,
  transcriptTurns,
  users,
} from '../src/db/schema.js';
import { DataFileError } from '../src/platform/data-loading/data-files.js';
import {
  resetDatabase,
  seedDatabase,
} from '../src/platform/data-loading/load-data.js';
import { snapshotDatabase } from './helpers/database-snapshot.js';
import {
  meetingDataFiles,
  meetingEntry,
  readLoadedMeetings,
  snapshotMeetingTables,
  transcriptEntry,
  writeMeetingFiles,
  type MeetingFolderContents,
} from './helpers/meeting-data.js';
import { createTestResources } from './helpers/test-resources.js';
import { inventedDataFiles } from './helpers/temp-data-dir.js';

const FOREIGN_KEY_VIOLATION = '23503';
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';

// The SQLSTATE of the PostgreSQL error behind a failed statement.
async function failureCodeOf(statement: Promise<unknown>): Promise<unknown> {
  try {
    await statement;
  } catch (error) {
    let current: unknown = error;
    while (current instanceof Error) {
      if ('code' in current && typeof current.code === 'string') {
        return current.code;
      }
      current = current.cause;
    }
    return error;
  }
  return 'no error';
}

function onlyRow<Row>(rows: readonly Row[]): Row {
  const [row] = rows;
  if (row === undefined) {
    throw new Error('the insert returned no row');
  }
  return row;
}

// The five meetings of the sample data, as the spec names its cases.
const SAMPLE_MEETING_SOURCE_IDS = [
  'meeting-lumiere-client',
  'meeting-lumiere-entretien',
  'meeting-lumiere-lancement',
  'meeting-moulin-point-rapide',
  'meeting-moulin-qualite',
];

const fullContents: MeetingFolderContents = {
  meetings: [
    meetingEntry({
      id: 'meeting-test-full',
      title: 'Point de lancement des tests',
      started_at: '2026-04-02T08:15:00+02:00',
      duration_minutes: 75,
      owner_id: 'user-test-g2',
      participant_ids: ['user-test-g3'],
      external_participants: [
        { name: 'Marcelle Externe', company: 'Maison Test', title: 'Cheffe' },
        { name: 'Nestor Externe' },
      ],
      shared_with: ['user-test-d2', 'user-test-g4'],
      language: 'fr, en',
      source: 'import',
      transcript: 'transcripts/full.json',
    }),
    meetingEntry({
      id: 'meeting-test-listed-owner',
      started_at: '2026-04-03T10:00:00Z',
      owner_id: 'user-test-g2',
      participant_ids: ['user-test-g2', 'user-test-g3'],
      transcript: 'transcripts/listed-owner.json',
    }),
  ],
  transcripts: {
    'transcripts/full.json': transcriptEntry('meeting-test-full', [
      { speaker: 'Hugo Testeur', start: 0, end: 5.5, text: 'Bonjour.' },
      { speaker: 'Speaker 1', start: 5.5, end: 12.25, text: 'Bonjour à vous.' },
      { speaker: 'Hugo Testeur', start: 12.25, end: 20, text: 'Commençons.' },
    ]),
    'transcripts/listed-owner.json': transcriptEntry(
      'meeting-test-listed-owner',
    ),
  },
};

describe('meeting data loading', () => {
  const resources = createTestResources();

  afterEach(async () => {
    await resources.release();
  });

  async function dataDirWith(contents: MeetingFolderContents): Promise<string> {
    const directory = await resources.dataDir(meetingDataFiles);
    await writeMeetingFiles(directory, contents);
    return directory;
  }

  async function missingDataDir(): Promise<string> {
    return join(await resources.dataDir(null), 'missing');
  }

  it('MEET-R1: seed loads meetings, participants, external participants, shares and turns from DATA_DIR', async () => {
    const { db } = await resources.migratedDatabase();
    const directory = await dataDirWith(fullContents);

    await seedDatabase(db, 'data', directory);

    const loaded = await readLoadedMeetings(db);
    expect([...loaded.keys()].sort()).toEqual([
      'meeting-test-full',
      'meeting-test-listed-owner',
    ]);
    const full = loaded.get('meeting-test-full');
    expect(full).toEqual({
      organizationSourceId: 'org-test-gamma',
      ownerSourceId: 'user-test-g2',
      title: 'Point de lancement des tests',
      startedAt: new Date('2026-04-02T06:15:00Z'),
      durationMinutes: 75,
      languages: ['fr', 'en'],
      source: 'import',
      participantSourceIds: ['user-test-g2', 'user-test-g3'],
      externalParticipants: [
        { name: 'Marcelle Externe', company: 'Maison Test', title: 'Cheffe' },
        { name: 'Nestor Externe', company: null, title: null },
      ],
      shareRecipientSourceIds: ['user-test-d2', 'user-test-g4'],
      turns: [
        {
          turnIndex: 0,
          speaker: 'Hugo Testeur',
          startSeconds: 0,
          endSeconds: 5.5,
          text: 'Bonjour.',
        },
        {
          turnIndex: 1,
          speaker: 'Speaker 1',
          startSeconds: 5.5,
          endSeconds: 12.25,
          text: 'Bonjour à vous.',
        },
        {
          turnIndex: 2,
          speaker: 'Hugo Testeur',
          startSeconds: 12.25,
          endSeconds: 20,
          text: 'Commençons.',
        },
      ],
    });
    // The owner listed among the participants is recorded once.
    expect(
      loaded.get('meeting-test-listed-owner')?.participantSourceIds,
    ).toEqual(['user-test-g2', 'user-test-g3']);
  });

  it('MEET-R1: seed and reset load the five sample meetings', async () => {
    const { db } = await resources.migratedDatabase();
    const sampleSourceIds = SAMPLE_MEETING_SOURCE_IDS;

    await seedDatabase(db, 'sample', await missingDataDir());

    expect([...(await readLoadedMeetings(db)).keys()].sort()).toEqual(
      sampleSourceIds,
    );
    expect(sampleSourceIds).toHaveLength(5);

    await resetDatabase(db, 'data', await dataDirWith(fullContents));
    expect([...(await readLoadedMeetings(db)).keys()].sort()).toEqual([
      'meeting-test-full',
      'meeting-test-listed-owner',
    ]);

    await resetDatabase(db, 'sample', await missingDataDir());
    expect([...(await readLoadedMeetings(db)).keys()].sort()).toEqual(
      sampleSourceIds,
    );
  });

  it('MEET-R1: a data folder without meetings.json loads no meetings', async () => {
    const { db } = await resources.migratedDatabase();
    const directory = await resources.dataDir(inventedDataFiles);

    await seedDatabase(db, 'data', directory);

    expect((await readLoadedMeetings(db)).size).toBe(0);
    expect((await snapshotDatabase(db)).users).toHaveLength(
      inventedDataFiles.users.length,
    );
  });

  const badCases: ReadonlyArray<
    Readonly<{
      name: string;
      contents: MeetingFolderContents;
      fileName: string;
      fieldPath: string;
    }>
  > = [
    {
      name: 'an unknown organization',
      contents: {
        meetings: [meetingEntry({ id: 'bad', organization_id: 'org-nowhere' })],
        transcripts: { 'transcripts/bad.json': transcriptEntry('bad') },
      },
      fileName: 'meetings.json',
      fieldPath: '[0].organization_id',
    },
    {
      name: 'an owner of another organization',
      contents: {
        meetings: [meetingEntry({ id: 'bad', owner_id: 'user-test-d1' })],
        transcripts: { 'transcripts/bad.json': transcriptEntry('bad') },
      },
      fileName: 'meetings.json',
      fieldPath: '[0].owner_id',
    },
    {
      name: 'a participant of another organization',
      contents: {
        meetings: [
          meetingEntry({ id: 'bad', participant_ids: ['user-test-d2'] }),
        ],
        transcripts: { 'transcripts/bad.json': transcriptEntry('bad') },
      },
      fileName: 'meetings.json',
      fieldPath: '[0].participant_ids[0]',
    },
    {
      name: 'an unknown share recipient',
      contents: {
        meetings: [meetingEntry({ id: 'bad', shared_with: ['user-nowhere'] })],
        transcripts: { 'transcripts/bad.json': transcriptEntry('bad') },
      },
      fileName: 'meetings.json',
      fieldPath: '[0].shared_with[0]',
    },
    {
      name: 'a missing transcript file',
      contents: { meetings: [meetingEntry({ id: 'bad' })], transcripts: {} },
      fileName: 'meetings.json',
      fieldPath: '[0].transcript',
    },
    {
      name: 'a transcript of the wrong shape',
      contents: {
        meetings: [meetingEntry({ id: 'bad' })],
        transcripts: {
          'transcripts/bad.json': {
            meeting_id: 'bad',
            turns: [
              { speaker: 'Hugo Testeur', start: 'zero', end: 1, text: 'x' },
            ],
          },
        },
      },
      fileName: 'transcript of meetings.json [0]',
      fieldPath: 'turns[0].start',
    },
    {
      name: 'a transcript path outside the folder',
      contents: {
        meetings: [meetingEntry({ id: 'bad', transcript: '../outside.json' })],
        transcripts: {},
      },
      fileName: 'meetings.json',
      fieldPath: '[0].transcript',
    },
  ];

  it.each(badCases)(
    'MEET-R2: seed fails before writing anything for $name',
    async ({ contents, fileName, fieldPath }) => {
      const { db } = await resources.migratedDatabase();
      const directory = await dataDirWith(contents);

      const failure = await seedDatabase(db, 'data', directory).then(
        () => null,
        (error: unknown) => error,
      );

      expect(failure).toBeInstanceOf(DataFileError);
      if (failure instanceof DataFileError) {
        expect(failure.fileName).toBe(fileName);
        expect(failure.fieldPath).toBe(fieldPath);
      }
      const snapshot = await snapshotDatabase(db);
      expect(snapshot.organizations).toEqual([]);
      expect(snapshot.users).toEqual([]);
      expect(snapshot.dataLoads).toEqual([]);
      const meetingTables = await snapshotMeetingTables(db);
      expect(Object.values(meetingTables).flat()).toEqual([]);
    },
  );

  it('MEET-R2: reset with a bad meeting leaves the database as it was', async () => {
    const { db } = await resources.migratedDatabase();
    await seedDatabase(db, 'data', await dataDirWith(fullContents));
    const before = {
      base: await snapshotDatabase(db),
      meetings: await snapshotMeetingTables(db),
    };
    expect(before.meetings.meetings.length).toBeGreaterThan(0);
    const badDirectory = await dataDirWith({
      meetings: [meetingEntry({ id: 'bad', owner_id: 'user-test-d1' })],
      transcripts: { 'transcripts/bad.json': transcriptEntry('bad') },
    });

    await expect(
      resetDatabase(db, 'data', badDirectory),
    ).rejects.toBeInstanceOf(DataFileError);

    expect({
      base: await snapshotDatabase(db),
      meetings: await snapshotMeetingTables(db),
    }).toEqual(before);
  });

  it('MEET-R2: the tables refuse a participant or an owner of another organization and accept a cross-organization share', async () => {
    const { db } = await resources.migratedDatabase();
    const gamma = onlyRow(
      await db
        .insert(organizations)
        .values({ sourceId: 'org-c-gamma', name: 'Gamma Contrainte' })
        .returning(),
    );
    const delta = onlyRow(
      await db
        .insert(organizations)
        .values({ sourceId: 'org-c-delta', name: 'Delta Contrainte' })
        .returning(),
    );
    const gammaUser = onlyRow(
      await db
        .insert(users)
        .values({
          organizationId: gamma.id,
          sourceId: 'user-c-gamma',
          name: 'Utilisatrice Gamma',
          email: 'gamma@contrainte.example',
          role: 'member',
        })
        .returning(),
    );
    const deltaUser = onlyRow(
      await db
        .insert(users)
        .values({
          organizationId: delta.id,
          sourceId: 'user-c-delta',
          name: 'Utilisateur Delta',
          email: 'delta@contrainte.example',
          role: 'member',
        })
        .returning(),
    );
    const meetingValues = {
      organizationId: gamma.id,
      title: 'Réunion de contrainte',
      startedAt: new Date('2026-05-01T09:00:00Z'),
      durationMinutes: 10,
      ownerId: gammaUser.id,
      languages: ['fr'],
      source: 'assistant',
    };
    const meeting = onlyRow(
      await db
        .insert(meetings)
        .values({ ...meetingValues, sourceId: 'meeting-c-1' })
        .returning(),
    );

    expect(
      await failureCodeOf(
        db.insert(meetingParticipants).values({
          organizationId: gamma.id,
          meetingId: meeting.id,
          userId: deltaUser.id,
        }),
      ),
    ).toBe(FOREIGN_KEY_VIOLATION);
    expect(
      await failureCodeOf(
        db.insert(meetings).values({
          ...meetingValues,
          sourceId: 'meeting-c-2',
          ownerId: deltaUser.id,
        }),
      ),
    ).toBe(FOREIGN_KEY_VIOLATION);
    expect(
      await failureCodeOf(
        db.insert(meetingShares).values({
          organizationId: gamma.id,
          meetingId: meeting.id,
          userId: deltaUser.id,
        }),
      ),
    ).toBe('no error');
    expect(
      await failureCodeOf(
        db.insert(meetings).values({
          ...meetingValues,
          sourceId: 'meeting-c-3',
          source: 'upload',
        }),
      ),
    ).toBe(CHECK_VIOLATION);
    expect(
      await failureCodeOf(
        db
          .insert(meetings)
          .values({ ...meetingValues, sourceId: 'meeting-c-1' }),
      ),
    ).toBe(UNIQUE_VIOLATION);
    expect(
      await failureCodeOf(
        db.insert(transcriptTurns).values({
          organizationId: delta.id,
          meetingId: meeting.id,
          turnIndex: 0,
          speaker: 'Quelqu’un',
          startSeconds: 0,
          endSeconds: 1,
          text: 'Texte inventé.',
        }),
      ),
    ).toBe(FOREIGN_KEY_VIOLATION);
    const [shareCount] = (
      await db.execute<{ count: string }>(
        sql`select count(*)::text as count from meeting_shares`,
      )
    ).rows;
    expect(shareCount?.count).toBe('1');
  });
});
