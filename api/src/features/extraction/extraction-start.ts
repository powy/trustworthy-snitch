import type { RunStatus } from './run-status.js';

export type LatestRunFacts = Readonly<{
  status: RunStatus;
  attempt: number;
  inputFingerprint: string;
}>;

export type StartDecision =
  | Readonly<{ kind: 'in_progress' }>
  | Readonly<{ kind: 'reuse' }>
  | Readonly<{ kind: 'create'; attempt: number }>;

// EXT-R2, R3, R4. No run -> create attempt 1; pending or running ->
// in_progress; done with the same fingerprint -> reuse; done with another
// fingerprint -> create attempt 1; failed -> create with latest.attempt + 1.
export function decideExtractionStart(
  _latest: LatestRunFacts | null,
  _inputFingerprint: string,
): StartDecision {
  throw new Error('not implemented');
}
