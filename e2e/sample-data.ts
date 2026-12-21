import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// The journeys read every name, title and text from the sample data files:
// they never write one.
export type SampleUser = {
  id: string;
  organizationId: string;
  name: string;
  email: string;
};
export type SampleOrganization = { id: string; name: string };
export type SampleMeeting = {
  id: string;
  title: string;
  // The ISO date-time of the file.
  startedAt: string;
  ownerId: string;
  participantIds: string[];
  sharedWith: string[];
};
export type RecordedItem = {
  type: 'action' | 'decision';
  text: string;
  owner: string | null;
  dueText: string | null;
  dueDate: string | null;
  sourceTurns: number[];
};
export type SampleTurn = {
  index: number;
  speaker: string;
  startSeconds: number;
  text: string;
};
export type RecordedExtraction = {
  failsFirstAttempt: boolean;
  items: RecordedItem[];
};

const sampleDataDir = join(__dirname, '..', 'sample-data');

function readJson(relativePath: string): unknown {
  return JSON.parse(readFileSync(join(sampleDataDir, relativePath), 'utf8'));
}

function recordOf(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`);
  }
  return Object.fromEntries(Object.entries(value));
}

function recordsOf(relativePath: string): Record<string, unknown>[] {
  const parsed = readJson(relativePath);
  if (!Array.isArray(parsed)) {
    throw new Error(`${relativePath} is not a list`);
  }
  return parsed.map((entry: unknown) => recordOf(entry, relativePath));
}

function textField(record: Record<string, unknown>, field: string): string {
  const value = record[field];
  if (typeof value !== 'string') {
    throw new Error(`a sample entry has no text ${field}`);
  }
  return value;
}

function nullableTextField(
  record: Record<string, unknown>,
  field: string,
): string | null {
  const value = record[field];
  if (value === undefined || value === null) {
    return null;
  }
  return textField(record, field);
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

function numberListField(
  record: Record<string, unknown>,
  field: string,
): number[] {
  const value = record[field];
  if (!Array.isArray(value)) {
    throw new Error(`a sample entry has no list ${field}`);
  }
  return value.map((item: unknown) => {
    if (typeof item !== 'number') {
      throw new Error(`a sample entry has a non-number item in ${field}`);
    }
    return item;
  });
}

export function readSampleOrganizations(): SampleOrganization[] {
  return recordsOf('organizations.json').map((record) => ({
    id: textField(record, 'id'),
    name: textField(record, 'name'),
  }));
}

export function readSampleUsers(): SampleUser[] {
  return recordsOf('users.json').map((record) => ({
    id: textField(record, 'id'),
    organizationId: textField(record, 'organization_id'),
    name: textField(record, 'name'),
    email: textField(record, 'email'),
  }));
}

export function readSampleMeetings(): SampleMeeting[] {
  return recordsOf('meetings.json').map((record) => {
    const ownerId = textField(record, 'owner_id');
    return {
      id: textField(record, 'id'),
      title: textField(record, 'title'),
      startedAt: textField(record, 'started_at'),
      ownerId,
      participantIds: [
        ...new Set([ownerId, ...textListField(record, 'participant_ids')]),
      ],
      sharedWith: textListField(record, 'shared_with'),
    };
  });
}

// The recorded extraction result of a meeting: one file per meeting source id.
// null when the meeting has no recorded result (the EXT-R8 case).
export function readRecordedExtraction(
  meetingId: string,
): RecordedExtraction | null {
  if (!existsSync(join(sampleDataDir, `extractions/${meetingId}.json`))) {
    return null;
  }
  const file = recordOf(
    readJson(`extractions/${meetingId}.json`),
    `the result of ${meetingId}`,
  );
  const items = file.items;
  if (!Array.isArray(items)) {
    throw new Error(`the result of ${meetingId} has no list of items`);
  }
  const simulate = file.simulate;
  return {
    failsFirstAttempt:
      simulate !== undefined &&
      recordOf(simulate, 'simulate').failFirstAttempt === true,
    items: items.map((entry: unknown) => {
      const record = recordOf(entry, 'a recorded item');
      const type = textField(record, 'type');
      if (type !== 'action' && type !== 'decision') {
        throw new Error(`a recorded item has the unknown type ${type}`);
      }
      return {
        type,
        text: textField(record, 'text'),
        owner: nullableTextField(record, 'owner'),
        dueText: nullableTextField(record, 'dueText'),
        dueDate: nullableTextField(record, 'dueDate'),
        sourceTurns: numberListField(record, 'sourceTurns'),
      };
    }),
  };
}

// The turns of a meeting's transcript, indexed by their position in the file.
export function readSampleTranscript(meetingId: string): SampleTurn[] {
  const file = recordOf(
    readJson(`transcripts/${meetingId}.json`),
    `the transcript of ${meetingId}`,
  );
  const turns = file.turns;
  if (!Array.isArray(turns)) {
    throw new Error(`the transcript of ${meetingId} has no list of turns`);
  }
  return turns.map((entry: unknown, index: number) => {
    const record = recordOf(entry, 'a transcript turn');
    const start = record.start;
    if (typeof start !== 'number') {
      throw new Error('a transcript turn has no start');
    }
    return {
      index,
      speaker: textField(record, 'speaker'),
      startSeconds: start,
      text: textField(record, 'text'),
    };
  });
}
