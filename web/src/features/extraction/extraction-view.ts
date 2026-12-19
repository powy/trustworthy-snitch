// Relative imports: the browser journeys load this file without the "@/" alias.
import type { ExtractionRunResponse } from '../../lib/api/types.gen.ts';

// EXT-R23: how often the page reads the latest run again while it is pending or running.
export const EXTRACTION_POLLING_INTERVAL_MS = 2000;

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
export function extractionViewOf(_run: ViewedRun | null): ExtractionView {
  throw new Error('not implemented');
}

// EXT-R23: 2000 while pending or running; false otherwise (done, failed, null,
// undefined = not loaded).
export function extractionPollingIntervalOf(
  _run:
    Readonly<{ status: ExtractionRunResponse['status'] }> | null | undefined,
): number | false {
  throw new Error('not implemented');
}

// EXT-R25: one message per run error code; null (a failed run without a code,
// never expected) gives the internal_error message.
export function runErrorMessageOf(
  _errorCode: ExtractionRunResponse['errorCode'],
): string {
  throw new Error('not implemented');
}

// Changes whenever the latest run changes run or status: the items list is read
// again with it (EXT-R23: the result without a reload).
export function extractionVersionOf(
  _run: Readonly<{
    id: string;
    status: ExtractionRunResponse['status'];
  }> | null,
): string {
  throw new Error('not implemented');
}
