import { decideExtractionStart } from './extraction-start.js';
import type { RunStatus } from './run-status.js';

const CURRENT_FINGERPRINT = 'fingerprint-of-the-current-inputs';
const OTHER_FINGERPRINT = 'fingerprint-of-other-inputs';

function latestRunOf(
  status: RunStatus,
  attempt: number,
  inputFingerprint: string,
) {
  return { status, attempt, inputFingerprint };
}

describe('decideExtractionStart', () => {
  it('EXT-R1: a meeting with no run gets a first attempt', () => {
    expect(decideExtractionStart(null, CURRENT_FINGERPRINT)).toEqual({
      kind: 'create',
      attempt: 1,
    });
  });

  it.each(['pending', 'running'] as const)(
    'EXT-R2: a %s run makes the start in progress, whatever its inputs',
    (status) => {
      expect(
        decideExtractionStart(
          latestRunOf(status, 1, CURRENT_FINGERPRINT),
          CURRENT_FINGERPRINT,
        ),
      ).toEqual({ kind: 'in_progress' });
      expect(
        decideExtractionStart(
          latestRunOf(status, 1, OTHER_FINGERPRINT),
          CURRENT_FINGERPRINT,
        ),
      ).toEqual({ kind: 'in_progress' });
    },
  );

  it('EXT-R3: a done run made from the same inputs is reused', () => {
    expect(
      decideExtractionStart(
        latestRunOf('done', 2, CURRENT_FINGERPRINT),
        CURRENT_FINGERPRINT,
      ),
    ).toEqual({ kind: 'reuse' });
  });

  it('EXT-R3: a done run made from other inputs gives a new first attempt', () => {
    expect(
      decideExtractionStart(
        latestRunOf('done', 2, OTHER_FINGERPRINT),
        CURRENT_FINGERPRINT,
      ),
    ).toEqual({ kind: 'create', attempt: 1 });
  });

  it('EXT-R4: a failed run gives an attempt one more, whatever its inputs', () => {
    expect(
      decideExtractionStart(
        latestRunOf('failed', 2, CURRENT_FINGERPRINT),
        CURRENT_FINGERPRINT,
      ),
    ).toEqual({ kind: 'create', attempt: 3 });
    expect(
      decideExtractionStart(
        latestRunOf('failed', 1, OTHER_FINGERPRINT),
        CURRENT_FINGERPRINT,
      ),
    ).toEqual({ kind: 'create', attempt: 2 });
  });
});
