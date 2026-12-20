import { buildExtractionPrompt } from '../features/extraction/extraction-prompt.js';
import {
  findMeetingBySourceId,
  listMeetingTurns,
} from '../features/extraction/extraction.repository.js';
import { CommandUsageError, parseSingleArgument } from './command-arguments.js';
import { MeetingNotFoundError } from './extraction-command-errors.js';
import { runCommand } from './run-command.js';

// EXT-R20: `extraction:prompt <meeting source id>` prints the prompt a model
// would receive for a loaded meeting, to give to a model by hand.
await runCommand(
  async ({ db }) => {
    const meetingSourceId = parseSingleArgument(
      process.argv.slice(2),
      'extraction:prompt <meeting source id>',
    );
    const meeting = await findMeetingBySourceId(db, meetingSourceId);
    if (meeting === null) {
      throw new MeetingNotFoundError();
    }
    return buildExtractionPrompt({
      meetingStartedAt: meeting.startedAt,
      organizationLanguage: meeting.organizationLanguage,
      turns: await listMeetingTurns(db, meeting.id),
    });
  },
  [CommandUsageError, MeetingNotFoundError],
);
