// Relative imports: the browser journeys load this file without the "@/" alias.
import { messages } from '../../messages/fr.ts';
import type { ExtractionRunResponse } from '../../lib/api/types.gen.ts';

// EXT-R23: how often the page reads the latest run again while it is pending or running.
export const EXTRACTION_POLLING_INTERVAL_MS = 2000;

type RunStatus = ExtractionRunResponse['status'];

type ViewedRun = Readonly<
  Pick<
    ExtractionRunResponse,
    'status' | 'errorCode' | 'actionCount' | 'decisionCount'
  >
>;

export type ExtractionView =
  | Readonly<{ kind: 'notStarted' }>
  | Readonly<{ kind: 'inProgress'; statusLabel: string }>
  | Readonly<{
      kind: 'done';
      statusLabel: string;
      isNothingDetected: boolean;
    }>
  | Readonly<{ kind: 'failed'; statusLabel: string; errorMessage: string }>;

// EXT-R22, R24, R25. null = no run yet.
export function extractionViewOf(run: ViewedRun | null): ExtractionView {
  if (run === null) {
    return { kind: 'notStarted' };
  }
  const statusLabel = messages.extraction.status[run.status];
  switch (run.status) {
    case 'pending':
    case 'running':
      return { kind: 'inProgress', statusLabel };
    case 'done':
      return {
        kind: 'done',
        statusLabel,
        isNothingDetected: run.actionCount + run.decisionCount === 0,
      };
    case 'failed':
      return {
        kind: 'failed',
        statusLabel,
        errorMessage: runErrorMessageOf(run.errorCode),
      };
  }
}

// EXT-R23: 2000 while pending or running; false otherwise (done, failed, null,
// undefined = not loaded).
export function extractionPollingIntervalOf(
  run: Readonly<{ status: RunStatus }> | null | undefined,
): number | false {
  if (run?.status === 'pending' || run?.status === 'running') {
    return EXTRACTION_POLLING_INTERVAL_MS;
  }
  return false;
}

// EXT-R3, EXT-D11: the API answers 200 when a start reused the finished run
// made from the same inputs, 202 when it created a run, 409 when one is in
// progress. Only the reuse changes nothing on the page, so the page says it.
const REUSED_RUN_STATUS = 200;

export function isReusedStart(responseStatus: number): boolean {
  return responseStatus === REUSED_RUN_STATUS;
}

// EXT-R25: one message per run error code; null (a failed run without a code,
// never expected) gives the internal_error message.
export function runErrorMessageOf(
  errorCode: ExtractionRunResponse['errorCode'],
): string {
  return messages.extraction.errors[errorCode ?? 'internal_error'];
}

// Changes whenever the latest run changes run or status: the items list is read
// again with it (EXT-R23: the result without a reload).
export function extractionVersionOf(
  run: Readonly<{ id: string; status: RunStatus }> | null,
): string {
  return run === null ? 'none' : `${run.id}:${run.status}`;
}

// LLM-R12: the token counts of a run, or null when it has none (replay, or not
// reached).
export function runTokenUsageLabelOf(
  run: Readonly<
    Pick<ExtractionRunResponse, 'inputTokens' | 'outputTokens'>
  > | null,
): string | null {
  if (run === null || run.inputTokens === null || run.outputTokens === null) {
    return null;
  }
  const format = new Intl.NumberFormat('fr-FR').format;
  return messages.extraction.tokenUsage(
    format(run.inputTokens),
    format(run.outputTokens),
  );
}
