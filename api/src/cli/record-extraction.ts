import { constants } from 'node:fs';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Database } from '../core/database/database.js';
import {
  ExtractorFailure,
  type Extractor,
  type TokenUsage,
} from '../features/extraction/extractor.js';
import {
  findMeetingBySourceId,
  listMeetingTurns,
} from '../features/extraction/extraction.repository.js';
import {
  checkRecordedResultTurns,
  describeRecordedResultProblem,
  type RecordedResultProblem,
} from '../features/extraction/recorded-result-check.js';
import { parseExtractorOutput } from '../platform/extraction-output/extractor-output.js';
import {
  RECORDED_RESULT_SUFFIX,
  RECORDED_RESULTS_FOLDER,
  isMissingFileError,
} from '../platform/data-loading/load-data.js';
import {
  ExtractionRecordFailedError,
  InvalidModelOutputError,
  MeetingNotFoundError,
  RecordedResultExistsError,
  UnusableSourceIdError,
} from './extraction-command-errors.js';

export { RECORDED_RESULTS_FOLDER };

export type RecordedExtraction = Readonly<{
  fileName: string;
  actionCount: number;
  decisionCount: number;
  usage: TokenUsage | null;
  // The items of the file that an extraction would drop (LLM-D5).
  turnProblems: readonly RecordedResultProblem[];
}>;

// The file name of a meeting's recorded result, or null when the source id
// cannot be a plain file name in one folder.
export function recordedResultFileNameOf(
  meetingSourceId: string,
): string | null {
  const isPlainName =
    !['/', '\\', '\u0000'].some((forbidden) =>
      meetingSourceId.includes(forbidden),
    ) &&
    meetingSourceId !== '.' &&
    meetingSourceId !== '..';
  return isPlainName ? `${meetingSourceId}${RECORDED_RESULT_SUFFIX}` : null;
}

// The one line the command prints on success: the file name, the counts and
// the tokens, never an item text, a name or a turn.
export function describeRecordedExtraction(
  recorded: RecordedExtraction,
): string {
  const tokens =
    recorded.usage === null
      ? 'no token count reported'
      : `${recorded.usage.inputTokens} input tokens, ${recorded.usage.outputTokens} output tokens`;
  return `${recorded.fileName} written to DATA_DIR/${RECORDED_RESULTS_FOLDER}: ${recorded.actionCount} actions, ${recorded.decisionCount} decisions; ${tokens}.`;
}

// The warning about a written file, or null when every item cites known turns.
// Positions and turn numbers only, never an item text or a name.
export function describeTurnProblems(
  recorded: RecordedExtraction,
): string | null {
  if (recorded.turnProblems.length === 0) {
    return null;
  }
  return [
    `Warning: ${recorded.fileName} was written, but an extraction would drop these items:`,
    ...recorded.turnProblems.map(describeRecordedResultProblem),
  ].join('\n');
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (isMissingFileError(error)) {
      return false;
    }
    throw error;
  }
}

function isFileExistsError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'EEXIST';
}

// Records the extraction of one loaded meeting into extractionsDirectory.
// Every refusal that can happen before the provider call comes first, so that
// it costs no token; the format of the answer is validated before anything is
// written. An item citing a wrong turn is written and reported (LLM-D5).
export async function recordExtraction(
  input: Readonly<{
    db: Database;
    extractor: Extractor;
    meetingSourceId: string;
    extractionsDirectory: string;
  }>,
): Promise<RecordedExtraction> {
  const { db, extractor, meetingSourceId, extractionsDirectory } = input;
  const fileName = recordedResultFileNameOf(meetingSourceId);
  if (fileName === null) {
    throw new UnusableSourceIdError();
  }
  const meeting = await findMeetingBySourceId(db, meetingSourceId);
  if (meeting === null) {
    throw new MeetingNotFoundError();
  }
  // The folder is made and checked now, so that an unusable one is refused
  // before the provider call and costs no token.
  await mkdir(extractionsDirectory, { recursive: true });
  await access(extractionsDirectory, constants.W_OK);
  const targetPath = join(extractionsDirectory, fileName);
  if (await fileExists(targetPath)) {
    throw new RecordedResultExistsError(fileName);
  }

  const turns = await listMeetingTurns(db, meeting.id);
  const result = await extractor
    .extract({
      meetingId: meeting.id,
      attempt: 1,
      meetingStartedAt: meeting.startedAt,
      organizationLanguage: meeting.organizationLanguage,
      turns,
    })
    .catch((error: unknown) => {
      throw error instanceof ExtractorFailure
        ? new ExtractionRecordFailedError(error.code)
        : error;
    });

  const output = parseExtractorOutput(result.output);
  if (output === null) {
    throw new InvalidModelOutputError();
  }
  const check = checkRecordedResultTurns(
    output,
    new Set(turns.map((turn) => turn.index)),
  );
  try {
    await writeFile(targetPath, `${JSON.stringify(output, null, 2)}\n`, {
      flag: 'wx',
    });
  } catch (error) {
    throw isFileExistsError(error)
      ? new RecordedResultExistsError(fileName)
      : error;
  }
  return {
    fileName,
    actionCount: check.actionCount,
    decisionCount: check.decisionCount,
    usage: result.usage,
    turnProblems: check.problems,
  };
}
