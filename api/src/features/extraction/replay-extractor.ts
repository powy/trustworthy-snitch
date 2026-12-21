import { setTimeout as waitFor } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import type { Database } from '../../core/database/database.js';
import { recordedExtractions } from '../../db/schema.js';
import {
  ExtractorFailure,
  type ExtractionInput,
  type Extractor,
  type ExtractorResult,
} from './extractor.js';

// EXT-R7, EXT-R8, EXT-R9: replays the result recorded with the meeting after
// a delay. The delay is a timer, so the event loop stays free (EXT-R6). The
// payload is returned as it was stored: the run validates it (EXT-R10).
export function createReplayExtractor(
  db: Database,
  delayMs: number,
): Extractor {
  async function extract(input: ExtractionInput): Promise<ExtractorResult> {
    await waitFor(delayMs);
    const [recorded] = await db
      .select({
        payload: recordedExtractions.payload,
        failFirstAttempt: recordedExtractions.failFirstAttempt,
      })
      .from(recordedExtractions)
      .where(eq(recordedExtractions.meetingId, input.meetingId));
    if (recorded === undefined) {
      throw new ExtractorFailure('no_recorded_result');
    }
    if (recorded.failFirstAttempt && input.attempt === 1) {
      throw new ExtractorFailure('simulated_failure');
    }
    return { output: recorded.payload, usage: null };
  }
  return { name: 'replay', model: null, extract };
}
