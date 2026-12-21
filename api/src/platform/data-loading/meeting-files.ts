import { isAbsolute, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import { DataFileError, parseFile, storableText } from './data-files.js';

const MEETINGS_FILE = 'meetings.json';

export type ExternalParticipantRecord = Readonly<{
  name: string;
  company: string | null;
  title: string | null;
}>;

export type MeetingRecord = Readonly<{
  sourceId: string;
  organizationSourceId: string;
  title: string;
  startedAt: Date;
  durationMinutes: number;
  ownerSourceId: string;
  // Every listed participant once, plus the owner once (MEET-R1).
  participantSourceIds: readonly string[];
  externalParticipants: readonly ExternalParticipantRecord[];
  sharedWithSourceIds: readonly string[];
  languages: readonly string[];
  source: 'assistant' | 'import';
  // As written in the file.
  transcriptPath: string;
}>;

export type TranscriptTurnRecord = Readonly<{
  turnIndex: number;
  speaker: string;
  startSeconds: number;
  endSeconds: number;
  text: string;
}>;

// The absolute path of a transcript, inside the data folder. Throws a
// DataFileError for an absolute path or one that leaves the folder.
export function resolveTranscriptPath(
  dataDirectory: string,
  meetingPosition: number,
  transcriptPath: string,
): string {
  const directory = resolve(dataDirectory);
  const path = resolve(directory, transcriptPath);
  const pathFromDirectory = relative(directory, path);
  const staysInside =
    !isAbsolute(transcriptPath) &&
    pathFromDirectory !== '' &&
    pathFromDirectory !== '..' &&
    !pathFromDirectory.startsWith(`..${sep}`) &&
    !isAbsolute(pathFromDirectory);
  if (!staysInside) {
    throw new DataFileError(
      MEETINGS_FILE,
      `[${meetingPosition}].transcript`,
      'must be a path inside the data folder',
    );
  }
  return path;
}

const transcriptFileSchema = z.object({
  meeting_id: storableText.min(1),
  turns: z.array(
    z.object({
      speaker: storableText.min(1),
      start: z.number().min(0),
      end: z.number().min(0),
      text: storableText,
    }),
  ),
});

// The turns of a transcript file, numbered from 0. Throws a DataFileError that
// names the meeting by its position, never by its title or its path.
export function parseTranscriptFile(
  meetingPosition: number,
  meetingSourceId: string,
  transcriptJson: string,
): readonly TranscriptTurnRecord[] {
  const fileName = `transcript of ${MEETINGS_FILE} [${meetingPosition}]`;
  const transcript = parseFile(
    fileName,
    transcriptJson,
    transcriptFileSchema,
    'must be an object with meeting_id and turns',
  );
  if (transcript.meeting_id !== meetingSourceId) {
    throw new DataFileError(
      fileName,
      'meeting_id',
      'does not name the meeting of the transcript',
    );
  }
  return transcript.turns.map((turn, turnIndex) => ({
    turnIndex,
    speaker: turn.speaker,
    startSeconds: turn.start,
    endSeconds: turn.end,
    text: turn.text,
  }));
}
