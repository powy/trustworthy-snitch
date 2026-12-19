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

const FIRST_ATTEMPT = 1;

// EXT-R2, R3, R4. No run -> create attempt 1; pending or running ->
// in_progress; done with the same fingerprint -> reuse; done with another
// fingerprint -> create attempt 1; failed -> create with latest.attempt + 1.
export function decideExtractionStart(
  latest: LatestRunFacts | null,
  inputFingerprint: string,
): StartDecision {
  if (latest === null) {
    return { kind: 'create', attempt: FIRST_ATTEMPT };
  }
  switch (latest.status) {
    case 'pending':
    case 'running':
      return { kind: 'in_progress' };
    case 'done':
      return latest.inputFingerprint === inputFingerprint
        ? { kind: 'reuse' }
        : { kind: 'create', attempt: FIRST_ATTEMPT };
    case 'failed':
      return { kind: 'create', attempt: latest.attempt + 1 };
  }
}
