import { DataFileError, parseDataFiles } from './data-files.js';
import { parseTranscriptFile, resolveTranscriptPath } from './meeting-files.js';

const MARKED_TITLE = 'MARKED-TITLE-91c2';
const MARKED_NAME = 'MARKED-NAME-5be8';
const MARKED_TEXT = 'MARKED-TURN-TEXT-d04f';
const MARKED_SOURCE_ID = 'MARKED-SOURCE-ID-37aa';

const organizations = [
  { id: 'org-a', name: 'Fonderie Test Alpha', sector: 'Métallurgie' },
  { id: 'org-b', name: 'Atelier Test Beta', sector: null },
];

function userOf(id: string, organizationId: string, email: string) {
  return {
    id,
    organization_id: organizationId,
    name: `Nom de ${id}`,
    email,
    title: null,
    role: 'member',
  };
}

const users = [
  userOf('user-a1', 'org-a', 'a1@alpha.example'),
  userOf('user-a2', 'org-a', 'a2@alpha.example'),
  userOf('user-a3', 'org-a', 'a3@alpha.example'),
  userOf('user-b1', 'org-b', 'b1@beta.example'),
];

function meetingOf(change: Record<string, unknown> = {}) {
  return {
    id: 'meeting-1',
    organization_id: 'org-a',
    title: `Point ${MARKED_TITLE}`,
    started_at: '2026-03-04T09:30:00Z',
    duration_minutes: 45,
    owner_id: 'user-a1',
    participant_ids: ['user-a2'],
    external_participants: [],
    shared_with: [],
    language: 'fr',
    source: 'assistant',
    transcript: 'transcripts/meeting-1.json',
    ...change,
  };
}

function parseMeetings(meetings: unknown) {
  return parseDataFiles({
    organizationsJson: JSON.stringify(organizations),
    usersJson: JSON.stringify(users),
    meetingsJson: JSON.stringify(meetings),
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

function expectRefusal(
  run: () => unknown,
  fileName: string,
  fieldPath: string | null,
): DataFileError {
  const error = dataFileErrorOf(run);
  expect(error.fileName).toBe(fileName);
  expect(error.fieldPath).toBe(fieldPath);
  return error;
}

describe('parseDataFiles: meetings', () => {
  it('MEET-R1: parseDataFiles returns the meetings of a valid meetings.json', () => {
    const dataSet = parseMeetings([
      meetingOf({
        participant_ids: ['user-a2', 'user-a3'],
        external_participants: [
          { name: 'Paulette Externe', company: 'Maison Test', title: 'Cheffe' },
          { name: 'Quentin Externe' },
        ],
        shared_with: ['user-a3', 'user-b1'],
        language: 'fr, en',
        source: 'import',
        started_at: '2026-03-04T10:30:00+01:00',
        duration_minutes: 0,
      }),
    ]);

    expect(dataSet.meetings).toEqual([
      {
        sourceId: 'meeting-1',
        organizationSourceId: 'org-a',
        title: `Point ${MARKED_TITLE}`,
        startedAt: new Date('2026-03-04T09:30:00Z'),
        durationMinutes: 0,
        ownerSourceId: 'user-a1',
        participantSourceIds: expect.arrayContaining([
          'user-a1',
          'user-a2',
          'user-a3',
        ]),
        externalParticipants: [
          { name: 'Paulette Externe', company: 'Maison Test', title: 'Cheffe' },
          { name: 'Quentin Externe', company: null, title: null },
        ],
        sharedWithSourceIds: ['user-a3', 'user-b1'],
        languages: ['fr', 'en'],
        source: 'import',
        transcriptPath: 'transcripts/meeting-1.json',
      },
    ]);
    expect(dataSet.meetings[0]?.participantSourceIds).toHaveLength(3);
    expect(dataSet.meetings[0]?.startedAt).toBeInstanceOf(Date);
  });

  it('MEET-R1: the owner is a participant even when not listed, and only once when listed', () => {
    const notListed = parseMeetings([
      meetingOf({ owner_id: 'user-a1', participant_ids: ['user-a2'] }),
    ]);
    const listed = parseMeetings([
      meetingOf({
        owner_id: 'user-a1',
        participant_ids: ['user-a1', 'user-a2'],
      }),
    ]);

    for (const dataSet of [notListed, listed]) {
      const participants = dataSet.meetings[0]?.participantSourceIds ?? [];
      expect(participants.filter((id) => id === 'user-a1')).toHaveLength(1);
      expect([...participants].sort()).toEqual(['user-a1', 'user-a2']);
    }
  });

  it('MEET-R1: no meetings.json gives no meetings', () => {
    const dataSet = parseDataFiles({
      organizationsJson: JSON.stringify(organizations),
      usersJson: JSON.stringify(users),
    });

    expect(dataSet.meetings).toEqual([]);
    expect(dataSet.users).toHaveLength(users.length);
  });

  it('MEET-R2: parseDataFiles refuses a meeting of an unknown organization', () => {
    expectRefusal(
      () =>
        parseMeetings([
          meetingOf(),
          meetingOf({ id: 'meeting-2', organization_id: 'org-unknown' }),
        ]),
      'meetings.json',
      '[1].organization_id',
    );
  });

  it('MEET-R2: parseDataFiles refuses an unknown owner, and an owner of another organization', () => {
    expectRefusal(
      () => parseMeetings([meetingOf({ owner_id: 'user-unknown' })]),
      'meetings.json',
      '[0].owner_id',
    );
    expectRefusal(
      () => parseMeetings([meetingOf({ owner_id: 'user-b1' })]),
      'meetings.json',
      '[0].owner_id',
    );
  });

  it('MEET-R2: parseDataFiles refuses an unknown participant, a participant of another organization, a participant listed twice', () => {
    expectRefusal(
      () =>
        parseMeetings([
          meetingOf({ participant_ids: ['user-a2', 'user-unknown'] }),
        ]),
      'meetings.json',
      '[0].participant_ids[1]',
    );
    expectRefusal(
      () => parseMeetings([meetingOf({ participant_ids: ['user-b1'] })]),
      'meetings.json',
      '[0].participant_ids[0]',
    );
    expectRefusal(
      () =>
        parseMeetings([
          meetingOf({ participant_ids: ['user-a2', 'user-a3', 'user-a2'] }),
        ]),
      'meetings.json',
      '[0].participant_ids[2]',
    );
  });

  it('MEET-R2: parseDataFiles refuses an unknown share recipient and one listed twice, accepts one of another organization', () => {
    expectRefusal(
      () => parseMeetings([meetingOf({ shared_with: ['user-unknown'] })]),
      'meetings.json',
      '[0].shared_with[0]',
    );
    expectRefusal(
      () => parseMeetings([meetingOf({ shared_with: ['user-a3', 'user-a3'] })]),
      'meetings.json',
      '[0].shared_with[1]',
    );

    const dataSet = parseMeetings([
      meetingOf({ shared_with: ['user-b1', 'user-a2'] }),
    ]);

    expect(dataSet.meetings[0]?.sharedWithSourceIds).toEqual([
      'user-b1',
      'user-a2',
    ]);
  });

  it('MEET-R2: parseDataFiles refuses a meetings.json that does not match its shape', () => {
    const { title: _title, ...withoutTitle } = meetingOf();
    const cases: ReadonlyArray<readonly [unknown, string | null]> = [
      [
        [meetingOf(), meetingOf({ id: 'meeting-2', source: 'upload' })],
        '[1].source',
      ],
      [[meetingOf({ started_at: '2026-03-04' })], '[0].started_at'],
      [[meetingOf({ started_at: '2026-03-04T09:30:00' })], '[0].started_at'],
      [[meetingOf({ duration_minutes: 12.5 })], '[0].duration_minutes'],
      [[withoutTitle], '[0].title'],
      [[meetingOf({ language: 'fr,,en' })], '[0].language'],
      [[meetingOf(), meetingOf({ title: 'Autre point' })], '[1].id'],
    ];

    for (const [meetings, fieldPath] of cases) {
      expectRefusal(() => parseMeetings(meetings), 'meetings.json', fieldPath);
    }
    expectRefusal(
      () =>
        parseDataFiles({
          organizationsJson: JSON.stringify(organizations),
          usersJson: JSON.stringify(users),
          meetingsJson: '{not json',
        }),
      'meetings.json',
      null,
    );
  });

  it('MEET-R2: error messages never quote a value', () => {
    const sensitive = {
      title: MARKED_TITLE,
      external_participants: [{ name: MARKED_NAME }],
    };
    const failures: ReadonlyArray<() => unknown> = [
      () => parseMeetings([meetingOf({ ...sensitive, source: 'upload' })]),
      () =>
        parseMeetings([
          meetingOf({ ...sensitive, organization_id: MARKED_SOURCE_ID }),
        ]),
      () =>
        parseMeetings([
          meetingOf({ ...sensitive, owner_id: MARKED_SOURCE_ID }),
        ]),
      () =>
        parseMeetings([
          meetingOf({ ...sensitive, participant_ids: [MARKED_SOURCE_ID] }),
        ]),
      () =>
        parseMeetings([
          meetingOf({ ...sensitive, shared_with: [MARKED_SOURCE_ID] }),
        ]),
      () =>
        parseMeetings([
          meetingOf({ ...sensitive, id: MARKED_SOURCE_ID }),
          meetingOf({ ...sensitive, id: MARKED_SOURCE_ID }),
        ]),
      () =>
        parseMeetings([meetingOf({ ...sensitive, started_at: MARKED_TITLE })]),
    ];

    for (const failure of failures) {
      const { message } = dataFileErrorOf(failure);
      expect(message).not.toContain(MARKED_TITLE);
      expect(message).not.toContain(MARKED_NAME);
      expect(message).not.toContain(MARKED_SOURCE_ID);
    }
  });
});

function transcriptOf(change: Record<string, unknown> = {}): string {
  return JSON.stringify({
    meeting_id: 'meeting-1',
    turns: [
      { speaker: 'Odile', start: 0, end: 4.5, text: 'Bonjour à tous.' },
      { speaker: 'Speaker 1', start: 4.5, end: 9, text: 'Bonjour.' },
      { speaker: 'Odile', start: 9, end: 12.25, text: 'Commençons.' },
    ],
    ...change,
  });
}

describe('parseTranscriptFile', () => {
  it('MEET-R1: parseTranscriptFile returns the turns in order, numbered from 0', () => {
    expect(parseTranscriptFile(0, 'meeting-1', transcriptOf())).toEqual([
      {
        turnIndex: 0,
        speaker: 'Odile',
        startSeconds: 0,
        endSeconds: 4.5,
        text: 'Bonjour à tous.',
      },
      {
        turnIndex: 1,
        speaker: 'Speaker 1',
        startSeconds: 4.5,
        endSeconds: 9,
        text: 'Bonjour.',
      },
      {
        turnIndex: 2,
        speaker: 'Odile',
        startSeconds: 9,
        endSeconds: 12.25,
        text: 'Commençons.',
      },
    ]);
  });

  it('MEET-R2: parseTranscriptFile refuses a transcript that does not match its shape', () => {
    const fileName = 'transcript of meetings.json [2]';
    const turn = { speaker: 'Odile', start: 0, end: 1, text: MARKED_TEXT };
    const { speaker: _speaker, ...turnWithoutSpeaker } = turn;
    const cases: ReadonlyArray<readonly [string, string | null]> = [
      ['{not json', null],
      ['[]', null],
      [
        transcriptOf({ turns: [turn, turn, turnWithoutSpeaker] }),
        'turns[2].speaker',
      ],
      [
        transcriptOf({ turns: [turn, { ...turn, start: 'zero' }] }),
        'turns[1].start',
      ],
      [
        transcriptOf({ turns: [turn, turn, turn, { ...turn, end: -1 }] }),
        'turns[3].end',
      ],
      [transcriptOf({ meeting_id: 'meeting-other' }), 'meeting_id'],
      [transcriptOf({ meeting_id: '' }), 'meeting_id'],
    ];

    for (const [transcriptJson, fieldPath] of cases) {
      const error = expectRefusal(
        () => parseTranscriptFile(2, 'meeting-1', transcriptJson),
        fileName,
        fieldPath,
      );
      expect(error.message).not.toContain(MARKED_TEXT);
    }
  });

  it('MEET-R2: parseTranscriptFile says a transcript that is a list must be an object', () => {
    const error = dataFileErrorOf(() =>
      parseTranscriptFile(2, 'meeting-1', '[]'),
    );

    expect(error.message).toContain(
      'must be an object with meeting_id and turns',
    );
    expect(error.message).not.toContain('must be a list');
  });
});

describe('values the database cannot store', () => {
  it('MEET-R2: parseDataFiles and parseTranscriptFile refuse values the database cannot store, naming the file and the field', () => {
    const NUL = '\u0000';
    const second = {
      id: 'meeting-2',
      transcript: 'transcripts/meeting-2.json',
    };

    expect(() =>
      parseMeetings([meetingOf({ duration_minutes: 2147483647 })]),
    ).not.toThrow();

    const meetingCases: ReadonlyArray<readonly [unknown, string]> = [
      [
        [meetingOf(), meetingOf({ ...second, duration_minutes: 2147483648 })],
        '[1].duration_minutes',
      ],
      [
        [meetingOf(), meetingOf({ ...second, title: `Point${NUL}suite` })],
        '[1].title',
      ],
      [
        [
          meetingOf(),
          meetingOf({
            ...second,
            external_participants: [{ name: `Paulette${NUL}Externe` }],
          }),
        ],
        '[1].external_participants[0].name',
      ],
    ];

    for (const [meetings, fieldPath] of meetingCases) {
      expectRefusal(() => parseMeetings(meetings), 'meetings.json', fieldPath);
    }

    const fileName = 'transcript of meetings.json [1]';
    const turn = { speaker: 'Odile', start: 0, end: 1, text: 'Bonjour.' };
    const transcriptCases: ReadonlyArray<readonly [string, string]> = [
      [
        transcriptOf({
          turns: [turn, turn, { ...turn, text: `Bon${NUL}jour.` }],
        }),
        'turns[2].text',
      ],
      [
        transcriptOf({
          turns: [turn, { ...turn, speaker: `Odi${NUL}le` }],
        }),
        'turns[1].speaker',
      ],
    ];

    for (const [transcriptJson, fieldPath] of transcriptCases) {
      expectRefusal(
        () => parseTranscriptFile(1, 'meeting-1', transcriptJson),
        fileName,
        fieldPath,
      );
    }
  });
});

describe('resolveTranscriptPath', () => {
  it('MEET-R2: resolveTranscriptPath keeps the path inside the data folder', () => {
    const resolved = resolveTranscriptPath(
      '/srv/test-data',
      0,
      'transcripts/meeting-1.json',
    );

    expect(resolved).toBe('/srv/test-data/transcripts/meeting-1.json');

    for (const escaping of [
      '../x.json',
      'transcripts/../../x.json',
      '/etc/x.json',
    ]) {
      expectRefusal(
        () => resolveTranscriptPath('/srv/test-data', 3, escaping),
        'meetings.json',
        '[3].transcript',
      );
    }
  });
});
