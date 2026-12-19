import { HttpException } from '@nestjs/common';
import { InvalidRequestError } from '../validation/invalid-request.error.js';

export type ProblemCode = 'invalid_request' | 'not_found' | 'internal_error';

export type ProblemDetails = {
  type: string;
  title: string;
  status: number;
  code: ProblemCode;
  detail?: string;
  errors?: { path: string; message: string }[];
};

export class ProblemError extends Error {
  constructor(
    readonly code: ProblemCode,
    readonly status: number,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'ProblemError';
  }
}

const PROBLEM_TITLES: Readonly<Record<ProblemCode, string>> = {
  invalid_request: 'The request is invalid',
  not_found: 'The resource was not found',
  internal_error: 'The server could not process the request',
};

function problemOf(
  code: ProblemCode,
  status: number,
  errors?: ProblemDetails['errors'],
): ProblemDetails {
  const problem = {
    type: `urn:snitch:problem:${code}`,
    title: PROBLEM_TITLES[code],
    status,
    code,
  };
  return errors === undefined ? problem : { ...problem, errors };
}

function isClientErrorStatus(status: unknown): status is number {
  return typeof status === 'number' && status >= 400 && status < 500;
}

// Errors raised by Express middleware (a body larger than the limit, for
// instance) are not Nest exceptions but carry the HTTP status of the failure.
function statusOfExternalError(exception: unknown): number | undefined {
  if (typeof exception !== 'object' || exception === null) {
    return undefined;
  }
  const status: unknown = 'status' in exception ? exception.status : undefined;
  return isClientErrorStatus(status) ? status : undefined;
}

function clientErrorProblemOf(status: number): ProblemDetails {
  return status === 404
    ? problemOf('not_found', 404)
    : problemOf('invalid_request', 400);
}

// Never copies the message of an unexpected error nor a submitted value: both
// can hold a secret or a transcript text (rule 12 of AGENTS.md).
export function toProblemDetails(exception: unknown): ProblemDetails {
  if (exception instanceof ProblemError) {
    return problemOf(exception.code, exception.status);
  }
  if (exception instanceof InvalidRequestError) {
    return problemOf(
      'invalid_request',
      400,
      exception.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  const clientErrorStatus =
    exception instanceof HttpException
      ? exception.getStatus()
      : statusOfExternalError(exception);
  if (isClientErrorStatus(clientErrorStatus)) {
    return clientErrorProblemOf(clientErrorStatus);
  }
  return problemOf('internal_error', 500);
}
