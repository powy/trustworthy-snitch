export type RunStatus = 'pending' | 'running' | 'done' | 'failed';

export type RunEvent = 'started' | 'succeeded' | 'failed';

export class InvalidRunTransitionError extends Error {
  constructor(
    readonly status: RunStatus,
    readonly event: RunEvent,
  ) {
    super(`A ${status} run cannot receive the event ${event}.`);
    this.name = 'InvalidRunTransitionError';
  }
}

// EXT-R5: pending + started -> running; running + succeeded -> done;
// running + failed -> failed; pending + failed -> failed. Any other pair throws
// InvalidRunTransitionError.
export function nextRunStatus(status: RunStatus, event: RunEvent): RunStatus {
  if (status === 'pending' && event === 'started') {
    return 'running';
  }
  if (status === 'running' && event === 'succeeded') {
    return 'done';
  }
  if ((status === 'running' || status === 'pending') && event === 'failed') {
    return 'failed';
  }
  throw new InvalidRunTransitionError(status, event);
}
