import type { Database } from '../../core/database/database.js';
import { parseExtractorOutput } from '../../platform/extraction-output/extractor-output.js';
import { planExtractedItems } from './extracted-items.js';
import {
  ExtractorFailure,
  type ExtractionInput,
  type Extractor,
} from './extractor.js';
import {
  findMeetingForExtraction,
  findMeetingPeople,
  listMeetingTurns,
  markRunDone,
  markRunFailed,
  markRunRunning,
  recordRunTokens,
  replaceMachineItems,
} from './extraction.repository.js';
import type { ExtractionRunRow, RunErrorCode } from './run-response.js';

// Only ids, statuses, codes and error names go to the log (EXT-R21).
export type RunLogger = Readonly<{
  log(message: string): void;
  error(message: string): void;
}>;

class InvalidExtractorOutputError extends Error {
  constructor() {
    super('invalid_output');
    this.name = 'InvalidExtractorOutputError';
  }
}

function errorCodeOf(error: unknown): RunErrorCode {
  if (error instanceof ExtractorFailure) {
    return error.code;
  }
  if (error instanceof InvalidExtractorOutputError) {
    return 'invalid_output';
  }
  return 'internal_error';
}

function errorNameOf(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}

async function loadExtractionContext(db: Database, run: ExtractionRunRow) {
  const meeting = await findMeetingForExtraction(db, run.meetingId);
  if (meeting === null) {
    throw new Error('The meeting of the run does not exist.');
  }
  const turns = await listMeetingTurns(db, run.meetingId);
  const people = await findMeetingPeople(db, run.meetingId, meeting.ownerId);
  const input: ExtractionInput = {
    meetingId: run.meetingId,
    attempt: run.attempt,
    meetingStartedAt: meeting.startedAt,
    organizationLanguage: meeting.organizationLanguage,
    turns,
  };
  return { input, people };
}

// Steps 2 to 6 of the run. Returns the number of dropped items.
async function produceItems(
  db: Database,
  extractor: Extractor,
  run: ExtractionRunRow,
): Promise<number> {
  const { input, people } = await loadExtractionContext(db, run);
  // Rule 10: no transaction is open during the call to the extractor.
  const result = await extractor.extract(input);
  // LLM-R6: the tokens are recorded even when the output turns out invalid.
  if (result.usage !== null) {
    await recordRunTokens(db, run.id, result.usage);
  }
  const output = parseExtractorOutput(result.output);
  if (output === null) {
    throw new InvalidExtractorOutputError();
  }
  const turnIndexes = new Set(input.turns.map((turn) => turn.index));
  const plan = planExtractedItems(output, turnIndexes, people);
  await db.transaction(async (transaction) => {
    const isStillRunning = await markRunDone(
      transaction,
      run.id,
      plan.droppedItems,
    );
    if (isStillRunning) {
      await replaceMachineItems(transaction, run, plan.items);
    }
  });
  return plan.droppedItems;
}

// The job handler (EXT-R5 to R16): pending -> running -> done or failed.
// Returns without doing anything when the run is not pending any more.
export async function runExtraction(
  db: Database,
  extractor: Extractor,
  runId: string,
  logger: RunLogger,
): Promise<void> {
  const run = await markRunRunning(db, runId);
  if (run === null) {
    return;
  }
  logger.log(`extraction run ${run.id} of meeting ${run.meetingId} running`);
  try {
    const droppedItems = await produceItems(db, extractor, run);
    logger.log(
      `extraction run ${run.id} of meeting ${run.meetingId} done, ${droppedItems} dropped items`,
    );
  } catch (error) {
    const errorCode = errorCodeOf(error);
    await markRunFailed(db, run.id, 'running', errorCode);
    const message = `extraction run ${run.id} of meeting ${run.meetingId} failed with ${errorCode}`;
    if (errorCode === 'internal_error') {
      logger.error(`${message} (${errorNameOf(error)})`);
    } else {
      logger.log(message);
    }
  }
}
