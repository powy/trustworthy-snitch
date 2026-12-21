import { describe, expect, it } from 'vitest';
import { messages } from '@/messages/fr';
import {
  EXTRACTION_POLLING_INTERVAL_MS,
  extractionPollingIntervalOf,
  extractionVersionOf,
  extractionViewOf,
  isReusedStart,
  runErrorMessageOf,
  runTokenUsageLabelOf,
} from './extraction-view.ts';

type Status = 'pending' | 'running' | 'done' | 'failed';
type ErrorCode =
  | 'no_recorded_result'
  | 'simulated_failure'
  | 'invalid_output'
  | 'provider_unavailable'
  | 'provider_error'
  | 'internal_error';

function runOf(
  status: Status,
  overrides: {
    errorCode?: ErrorCode | null;
    actionCount?: number;
    decisionCount?: number;
  } = {},
) {
  return {
    status,
    errorCode: overrides.errorCode ?? null,
    actionCount: overrides.actionCount ?? 0,
    decisionCount: overrides.decisionCount ?? 0,
  };
}

describe('extractionViewOf', () => {
  it('EXT-R22: no run is shown as not started', () => {
    expect(extractionViewOf(null)).toEqual({ kind: 'notStarted' });
  });

  it('EXT-R22: each state has its own label', () => {
    const pending = extractionViewOf(runOf('pending'));
    const running = extractionViewOf(runOf('running'));
    const done = extractionViewOf(runOf('done', { actionCount: 1 }));
    const failed = extractionViewOf(
      runOf('failed', { errorCode: 'simulated_failure' }),
    );

    expect(pending).toMatchObject({
      kind: 'inProgress',
      statusLabel: messages.extraction.status.pending,
    });
    expect(running).toMatchObject({
      kind: 'inProgress',
      statusLabel: messages.extraction.status.running,
    });
    expect(done).toMatchObject({
      kind: 'done',
      statusLabel: messages.extraction.status.done,
    });
    expect(failed).toMatchObject({
      kind: 'failed',
      statusLabel: messages.extraction.status.failed,
    });
    const labels = [pending, running, done, failed].map((view) =>
      'statusLabel' in view ? view.statusLabel : '',
    );
    expect(new Set(labels).size).toBe(4);
  });

  it('EXT-R24: a done run with no item is "nothing detected", distinct from a failure', () => {
    expect(extractionViewOf(runOf('done'))).toMatchObject({
      kind: 'done',
      isNothingDetected: true,
    });
    expect(extractionViewOf(runOf('done', { actionCount: 2 }))).toMatchObject({
      kind: 'done',
      isNothingDetected: false,
    });
    expect(extractionViewOf(runOf('done', { decisionCount: 1 }))).toMatchObject(
      { kind: 'done', isNothingDetected: false },
    );
    expect(
      extractionViewOf(runOf('failed', { errorCode: 'internal_error' })).kind,
    ).toBe('failed');
  });

  it('EXT-R25: a failed run carries the message of its error code', () => {
    const codes: ErrorCode[] = [
      'no_recorded_result',
      'simulated_failure',
      'invalid_output',
      'provider_unavailable',
      'provider_error',
      'internal_error',
    ];
    const messagesShown = codes.map((errorCode) => {
      const view = extractionViewOf(runOf('failed', { errorCode }));
      expect(view).toMatchObject({
        kind: 'failed',
        errorMessage: messages.extraction.errors[errorCode],
      });
      return messages.extraction.errors[errorCode];
    });
    expect(new Set(messagesShown).size).toBe(6);
    expect(runErrorMessageOf('provider_unavailable')).toBe(
      messages.extraction.errors.provider_unavailable,
    );
    expect(runErrorMessageOf(null)).toBe(
      messages.extraction.errors.internal_error,
    );
  });
});

describe('extractionPollingIntervalOf', () => {
  it('EXT-R23: the page polls every 2 seconds while a run is pending or running only', () => {
    expect(EXTRACTION_POLLING_INTERVAL_MS).toBe(2000);
    expect(extractionPollingIntervalOf({ status: 'pending' })).toBe(2000);
    expect(extractionPollingIntervalOf({ status: 'running' })).toBe(2000);
    expect(extractionPollingIntervalOf({ status: 'done' })).toBe(false);
    expect(extractionPollingIntervalOf({ status: 'failed' })).toBe(false);
    expect(extractionPollingIntervalOf(null)).toBe(false);
    expect(extractionPollingIntervalOf(undefined)).toBe(false);
  });
});

describe('isReusedStart', () => {
  it('EXT-D11: a start is a reuse when the API answers 200, not when it creates a run (202) or one is in progress (409)', () => {
    expect(isReusedStart(200)).toBe(true);
    expect(isReusedStart(202)).toBe(false);
    expect(isReusedStart(409)).toBe(false);
  });
});

describe('extractionVersionOf', () => {
  it('EXT-R23: the extraction version changes with the run and its status', () => {
    expect(extractionVersionOf(null)).toBe('none');
    expect(extractionVersionOf(null)).toBe(extractionVersionOf(null));
    expect(extractionVersionOf({ id: 'run-a', status: 'pending' })).not.toBe(
      extractionVersionOf({ id: 'run-a', status: 'done' }),
    );
    expect(extractionVersionOf({ id: 'run-a', status: 'done' })).not.toBe(
      extractionVersionOf({ id: 'run-b', status: 'done' }),
    );
    expect(extractionVersionOf({ id: 'run-a', status: 'done' })).toBe(
      extractionVersionOf({ id: 'run-a', status: 'done' }),
    );
    expect(extractionVersionOf({ id: 'run-a', status: 'done' })).not.toBe(
      extractionVersionOf(null),
    );
  });
});

describe('runTokenUsageLabelOf', () => {
  it('LLM-R12: the token counts of a run are shown when it has them', () => {
    expect(
      runTokenUsageLabelOf({ inputTokens: 12345, outputTokens: 987 }),
    ).toBe(
      messages.extraction.tokenUsage(
        new Intl.NumberFormat('fr-FR').format(12345),
        '987',
      ),
    );
  });

  it('LLM-R12: no token line for a run without counts', () => {
    expect(runTokenUsageLabelOf(null)).toBeNull();
    expect(
      runTokenUsageLabelOf({ inputTokens: null, outputTokens: null }),
    ).toBeNull();
    expect(
      runTokenUsageLabelOf({ inputTokens: 10, outputTokens: null }),
    ).toBeNull();
    expect(
      runTokenUsageLabelOf({ inputTokens: null, outputTokens: 10 }),
    ).toBeNull();
  });
});
