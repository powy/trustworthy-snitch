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
  _dataDirectory: string,
  _meetingPosition: number,
  _transcriptPath: string,
): string {
  throw new Error('not implemented');
}

// The turns of a transcript file, numbered from 0. Throws a DataFileError.
export function parseTranscriptFile(
  _meetingPosition: number,
  _meetingSourceId: string,
  _transcriptJson: string,
): readonly TranscriptTurnRecord[] {
  throw new Error('not implemented');
}
