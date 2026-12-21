import {
  InvalidRunTransitionError,
  nextRunStatus,
  type RunEvent,
  type RunStatus,
} from './run-status.js';

describe('nextRunStatus', () => {
  it.each([
    ['pending', 'started', 'running'],
    ['running', 'succeeded', 'done'],
    ['running', 'failed', 'failed'],
    ['pending', 'failed', 'failed'],
  ] as const)(
    'EXT-R5: a %s run that receives %s becomes %s',
    (status, event, expected) => {
      expect(nextRunStatus(status, event)).toBe(expected);
    },
  );

  it.each([
    ['done', 'started'],
    ['done', 'succeeded'],
    ['done', 'failed'],
    ['failed', 'started'],
    ['failed', 'succeeded'],
    ['failed', 'failed'],
    ['running', 'started'],
    ['pending', 'succeeded'],
  ] as const satisfies ReadonlyArray<readonly [RunStatus, RunEvent]>)(
    'EXT-R5: a %s run that receives %s is an invalid transition',
    (status, event) => {
      expect(() => nextRunStatus(status, event)).toThrow(
        InvalidRunTransitionError,
      );
    },
  );
});
