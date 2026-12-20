import { resolve } from 'node:path';
import {
  findMeetingBySourceId,
  listMeetingTurns,
} from '../features/extraction/extraction.repository.js';
import {
  checkRecordedResultTurns,
  describeRecordedResultProblem,
} from '../features/extraction/recorded-result-check.js';
import { DataFileError } from '../platform/data-loading/data-files.js';
import { readRecordedResultFile } from '../platform/data-loading/load-data.js';
import { CommandUsageError, parseSingleArgument } from './command-arguments.js';
import {
  MeetingNotFoundError,
  RecordedResultMismatchError,
} from './extraction-command-errors.js';
import { runCommand } from './run-command.js';

// EXT-R20: `extraction:check <file>` checks a recorded result against the
// output format and the turns of the meeting its name designates.
await runCommand(
  async ({ db }) => {
    const filePath = resolve(
      parseSingleArgument(process.argv.slice(2), 'extraction:check <file>'),
    );
    const { meetingSourceId, result } = await readRecordedResultFile(filePath);
    const fileName = `${meetingSourceId}.json`;
    const meeting = await findMeetingBySourceId(db, meetingSourceId);
    if (meeting === null) {
      throw new MeetingNotFoundError();
    }
    const turns = await listMeetingTurns(db, meeting.id);
    const check = checkRecordedResultTurns(
      result.output,
      new Set(turns.map((turn) => turn.index)),
    );
    if (check.problems.length > 0) {
      throw new RecordedResultMismatchError(
        fileName,
        check.problems.map(describeRecordedResultProblem),
      );
    }
    return `${fileName} matches the output format and the turns of its meeting: ${check.actionCount} actions, ${check.decisionCount} decisions.`;
  },
  [
    CommandUsageError,
    MeetingNotFoundError,
    DataFileError,
    RecordedResultMismatchError,
  ],
);
