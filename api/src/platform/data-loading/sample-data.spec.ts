import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { recordedResultFileSchema } from '../extraction-output/extractor-output.js';
import {
  parseDataFiles,
  type DataSet,
  type MeetingRecord,
} from './data-files.js';
import { SAMPLE_DATA_DIR } from './load-data.js';
import { parseTranscriptFile, resolveTranscriptPath } from './meeting-files.js';

describe('sample data', () => {
  it('BASE-R3: the sample data is valid: two organizations, three users each, one admin each', () => {
    const dataSet = parseDataFiles({
      organizationsJson: readFileSync(
        join(SAMPLE_DATA_DIR, 'organizations.json'),
        'utf8',
      ),
      usersJson: readFileSync(join(SAMPLE_DATA_DIR, 'users.json'), 'utf8'),
    });

    expect(dataSet.organizations).toHaveLength(2);
    for (const organization of dataSet.organizations) {
      const members = dataSet.users.filter(
        (user) => user.organizationSourceId === organization.sourceId,
      );
      expect(members).toHaveLength(3);
      expect(members.filter((user) => user.role === 'admin')).toHaveLength(1);
    }
    expect(dataSet.users).toHaveLength(6);
  });
});

const listedParticipantsSchema = z.array(
  z.object({ id: z.string(), participant_ids: z.array(z.string()) }),
);

function readSampleMeetingsFile(): DataSet {
  return parseDataFiles({
    organizationsJson: readFileSync(
      join(SAMPLE_DATA_DIR, 'organizations.json'),
      'utf8',
    ),
    usersJson: readFileSync(join(SAMPLE_DATA_DIR, 'users.json'), 'utf8'),
    meetingsJson: readFileSync(join(SAMPLE_DATA_DIR, 'meetings.json'), 'utf8'),
  });
}

function meetingOfSourceId(
  meetings: readonly MeetingRecord[],
  sourceId: string,
): MeetingRecord {
  const meeting = meetings.find((candidate) => candidate.sourceId === sourceId);
  if (meeting === undefined) {
    throw new Error(`the sample has no meeting ${sourceId}`);
  }
  return meeting;
}

function transcriptOfMeeting(
  meetings: readonly MeetingRecord[],
  meeting: MeetingRecord,
) {
  const position = meetings.indexOf(meeting);
  const transcriptPath = resolveTranscriptPath(
    SAMPLE_DATA_DIR,
    position,
    meeting.transcriptPath,
  );
  return parseTranscriptFile(
    position,
    meeting.sourceId,
    readFileSync(transcriptPath, 'utf8'),
  );
}

describe('sample data: meetings', () => {
  it('MEET-R1: the sample data has the five meetings of the spec', () => {
    const { meetings, users } = readSampleMeetingsFile();
    const organizationOf = (userSourceId: string) =>
      users.find((user) => user.sourceId === userSourceId)
        ?.organizationSourceId;

    expect(meetings.map((meeting) => meeting.sourceId).sort()).toEqual([
      'meeting-lumiere-client',
      'meeting-lumiere-entretien',
      'meeting-lumiere-lancement',
      'meeting-moulin-point-rapide',
      'meeting-moulin-qualite',
    ]);
    for (const meeting of meetings) {
      expect(transcriptOfMeeting(meetings, meeting).length).toBeGreaterThan(0);
    }
    const startTimes = meetings.map((meeting) => meeting.startedAt.getTime());
    expect(new Set(startTimes).size).toBe(meetings.length);

    const launch = meetingOfSourceId(meetings, 'meeting-lumiere-lancement');
    expect(launch.sharedWithSourceIds.length).toBeGreaterThan(0);
    for (const recipient of launch.sharedWithSourceIds) {
      expect(organizationOf(recipient)).toBe(launch.organizationSourceId);
      expect(launch.participantSourceIds).not.toContain(recipient);
    }

    const interview = meetingOfSourceId(meetings, 'meeting-lumiere-entretien');
    expect(interview.participantSourceIds).toHaveLength(2);
    expect(interview.sharedWithSourceIds).toEqual([]);
    const admins = users.filter(
      (user) =>
        user.organizationSourceId === interview.organizationSourceId &&
        user.role === 'admin',
    );
    expect(admins).toHaveLength(1);
    for (const admin of admins) {
      expect(interview.participantSourceIds).not.toContain(admin.sourceId);
    }

    const quality = meetingOfSourceId(meetings, 'meeting-moulin-qualite');
    expect(
      quality.sharedWithSourceIds.some(
        (recipient) =>
          organizationOf(recipient) !== quality.organizationSourceId,
      ),
    ).toBe(true);

    const client = meetingOfSourceId(meetings, 'meeting-lumiere-client');
    expect(client.externalParticipants.length).toBeGreaterThanOrEqual(1);
    expect(client.participantSourceIds).toContain(client.ownerSourceId);
    const rawMeetings = listedParticipantsSchema.parse(
      JSON.parse(readFileSync(join(SAMPLE_DATA_DIR, 'meetings.json'), 'utf8')),
    );
    const rawClient = rawMeetings.find((raw) => raw.id === client.sourceId);
    expect(rawClient?.participant_ids).not.toContain(client.ownerSourceId);
    expect(
      transcriptOfMeeting(meetings, client).some(
        (turn) => turn.speaker === 'Speaker 1',
      ),
    ).toBe(true);
  });
});

const RECORDED_RESULTS_DIRECTORY = join(SAMPLE_DATA_DIR, 'extractions');

function recordedResultFileNames(): string[] {
  return existsSync(RECORDED_RESULTS_DIRECTORY)
    ? readdirSync(RECORDED_RESULTS_DIRECTORY)
        .filter((fileName) => fileName.endsWith('.json'))
        .sort()
    : [];
}

function readRecordedResult(fileName: string) {
  return recordedResultFileSchema.parse(
    JSON.parse(
      readFileSync(join(RECORDED_RESULTS_DIRECTORY, fileName), 'utf8'),
    ),
  );
}

describe('sample data: recorded results', () => {
  it('EXT-R19: every recorded result of the sample is valid, names a sample meeting and cites existing turns', () => {
    const { meetings } = readSampleMeetingsFile();
    const fileNames = recordedResultFileNames();

    expect(fileNames).toEqual([
      'meeting-lumiere-lancement.json',
      'meeting-moulin-point-rapide.json',
      'meeting-moulin-qualite.json',
    ]);
    for (const fileName of fileNames) {
      const meeting = meetingOfSourceId(
        meetings,
        fileName.replace('.json', ''),
      );
      const turnIndexes = new Set(
        transcriptOfMeeting(meetings, meeting).map((turn) => turn.turnIndex),
      );
      const { output } = readRecordedResult(fileName);

      for (const item of output.items) {
        expect(item.sourceTurns.length, fileName).toBeGreaterThan(0);
        for (const turnIndex of item.sourceTurns) {
          expect(
            turnIndexes.has(turnIndex),
            `${fileName} turn ${turnIndex}`,
          ).toBe(true);
        }
      }
    }
  });

  it('EXT-R19: the sample has one result that fails its first attempt, one with no item, and meetings with no result', () => {
    const { meetings } = readSampleMeetingsFile();
    const fileNames = recordedResultFileNames();
    const results = fileNames.map((fileName) => ({
      sourceId: fileName.replace('.json', ''),
      ...readRecordedResult(fileName),
    }));

    expect(
      results
        .filter((result) => result.failFirstAttempt)
        .map((result) => result.sourceId),
    ).toEqual(['meeting-moulin-qualite']);
    expect(
      results
        .filter((result) => result.output.items.length === 0)
        .map((result) => result.sourceId),
    ).toEqual(['meeting-moulin-point-rapide']);
    const launch = results.find(
      (result) => result.sourceId === 'meeting-lumiere-lancement',
    );
    expect(launch?.output.items.length).toBeGreaterThan(1);
    expect(
      meetings
        .map((meeting) => meeting.sourceId)
        .filter(
          (sourceId) => !results.some((result) => result.sourceId === sourceId),
        )
        .sort(),
    ).toEqual(['meeting-lumiere-client', 'meeting-lumiere-entretien']);
  });
});
