import { join } from 'node:path';
import { createLlmExtractor } from '../features/extraction/llm/llm-extractor.js';
import { createLlmProvider } from '../features/extraction/llm/llm-providers.js';
import type { RunLogger } from '../features/extraction/run-extraction.js';
import { CommandUsageError, parseSingleArgument } from './command-arguments.js';
import {
  ExtractionRecordFailedError,
  InvalidModelOutputError,
  LlmNotConfiguredError,
  MeetingNotFoundError,
  RecordedResultExistsError,
  UnusableSourceIdError,
} from './extraction-command-errors.js';
import {
  RECORDED_RESULTS_FOLDER,
  describeRecordedExtraction,
  describeTurnProblems,
  recordExtraction,
} from './record-extraction.js';
import { runCommand } from './run-command.js';

// The command's stdout holds the result line only: the extractor's log lines
// (ids, durations, counts, codes) go to stderr.
const stderrLogger: RunLogger = {
  log: (message) => process.stderr.write(`${message}\n`),
  error: (message) => process.stderr.write(`${message}\n`),
};

// LLM-R11: `extraction:record <meeting source id>` sends the meeting's
// transcript to the configured model and writes its answer as a recorded
// result in DATA_DIR/extractions.
await runCommand(
  async ({ config, db }) => {
    const meetingSourceId = parseSingleArgument(
      process.argv.slice(2),
      'extraction:record <meeting source id>',
    );
    if (config.extractor !== 'llm' || config.llm === null) {
      throw new LlmNotConfiguredError();
    }
    const extractor = createLlmExtractor(createLlmProvider(config.llm), {
      model: config.llm.model,
      maxOutputTokens: config.llm.maxOutputTokens,
      logger: stderrLogger,
    });
    const recorded = await recordExtraction({
      db,
      extractor,
      meetingSourceId,
      extractionsDirectory: join(config.dataDir, RECORDED_RESULTS_FOLDER),
    });
    const warning = describeTurnProblems(recorded);
    if (warning !== null) {
      stderrLogger.log(warning);
    }
    return describeRecordedExtraction(recorded);
  },
  [
    CommandUsageError,
    LlmNotConfiguredError,
    UnusableSourceIdError,
    MeetingNotFoundError,
    RecordedResultExistsError,
    InvalidModelOutputError,
    ExtractionRecordFailedError,
  ],
);
