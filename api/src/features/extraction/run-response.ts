import type { extractionRuns } from '../../db/schema.js';

export type ExtractionRunRow = typeof extractionRuns.$inferSelect;

// Dates are ISO strings, or null when not reached.
export type RunResponse = Readonly<{
  id: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  attempt: number;
  extractor: 'replay' | 'llm';
  errorCode: string | null;
  actionCount: number;
  decisionCount: number;
  droppedItems: number;
  inputTokens: number | null;
  outputTokens: number | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}>;

// The counts are the items whose extraction_run_id is the run: no column
// stores them.
export function runResponseOf(
  _row: ExtractionRunRow,
  _counts: Readonly<{ actionCount: number; decisionCount: number }>,
): RunResponse {
  throw new Error('not implemented');
}
