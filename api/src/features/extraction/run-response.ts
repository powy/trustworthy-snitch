import { z } from 'zod';
import type { extractionRuns } from '../../db/schema.js';
import type { LatestRunFacts } from './extraction-start.js';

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

// The columns are plain text in the database: they are parsed, not trusted.
const runStatusSchema = z.enum(['pending', 'running', 'done', 'failed']);
const extractorNameSchema = z.enum(['replay', 'llm']);

function isoOrNull(date: Date | null): string | null {
  return date === null ? null : date.toISOString();
}

// The counts are the items whose extraction_run_id is the run: no column
// stores them.
export function runResponseOf(
  row: ExtractionRunRow,
  counts: Readonly<{ actionCount: number; decisionCount: number }>,
): RunResponse {
  return {
    id: row.id,
    status: runStatusSchema.parse(row.status),
    attempt: row.attempt,
    extractor: extractorNameSchema.parse(row.extractor),
    errorCode: row.errorCode,
    actionCount: counts.actionCount,
    decisionCount: counts.decisionCount,
    droppedItems: row.droppedItems,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    createdAt: row.createdAt.toISOString(),
    startedAt: isoOrNull(row.startedAt),
    finishedAt: isoOrNull(row.finishedAt),
  };
}

// What decideExtractionStart needs of the latest run.
export function latestRunFactsOf(row: ExtractionRunRow): LatestRunFacts {
  return {
    status: runStatusSchema.parse(row.status),
    attempt: row.attempt,
    inputFingerprint: row.inputFingerprint,
  };
}
