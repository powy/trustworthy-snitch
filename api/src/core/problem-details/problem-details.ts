import { HttpException } from '@nestjs/common';
import { InvalidRequestError } from '../validation/invalid-request.error.js';

export type ProblemCode =
  | 'invalid_request'
  | 'not_found'
  | 'not_meeting_owner'
  | 'no_current_user'
  | 'invalid_credentials'
  | 'invalid_origin'
  | 'user_not_found'
  | 'extraction_in_progress'
  | 'invalid_owner'
  | 'not_an_action'
  | 'invalid_source_turn'
  | 'invalid_recipient'
  | 'internal_error';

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
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'ProblemError';
  }
}

const PROBLEM_TITLES: Readonly<Record<ProblemCode, string>> = {
  invalid_request: 'The request is invalid',
  not_found: 'The resource was not found',
  not_meeting_owner: 'Only the owner of the meeting may do this',
  no_current_user: 'No user is signed in',
  invalid_credentials: 'The email or the password is wrong',
  invalid_origin: 'The request comes from another origin',
  user_not_found: 'The user was not found',
  extraction_in_progress:
    'An extraction of this meeting is already in progress',
  invalid_owner:
    'The owner is not a user of the organization, an external participant of the meeting, or a name of 1 to 200 characters',
  not_an_action: 'The deadline and the status exist on an action only',
  invalid_source_turn:
    "A source turn does not exist in the meeting's transcript",
  invalid_recipient:
    "The recipient is not another user of the item's organization",
  internal_error: 'The server could not process the request',
};

// One status per code: a code and its status can never disagree.
const PROBLEM_STATUSES: Readonly<Record<ProblemCode, number>> = {
  invalid_request: 400,
  not_found: 404,
  not_meeting_owner: 403,
  no_current_user: 401,
  invalid_credentials: 401,
  invalid_origin: 403,
  user_not_found: 404,
  extraction_in_progress: 409,
  invalid_owner: 422,
  not_an_action: 422,
  invalid_source_turn: 422,
  invalid_recipient: 422,
  internal_error: 500,
};

function problemOf(
  code: ProblemCode,
  errors?: ProblemDetails['errors'],
): ProblemDetails {
  const problem = {
    type: `urn:snitch:problem:${code}`,
    title: PROBLEM_TITLES[code],
    status: PROBLEM_STATUSES[code],
    code,
  };
  return errors === undefined ? problem : { ...problem, errors };
}

function isClientErrorStatus(status: number): boolean {
  return status >= 400 && status < 500;
}

function clientErrorProblemOf(status: number): ProblemDetails {
  return status === 404 ? problemOf('not_found') : problemOf('invalid_request');
}

// Never copies the message of an unexpected error nor a submitted value: both
// can hold a secret or a transcript text (rule 12 of AGENTS.md). Errors that
// are not Nest exceptions are internal errors.
export function toProblemDetails(exception: unknown): ProblemDetails {
  if (exception instanceof ProblemError) {
    return problemOf(exception.code);
  }
  if (exception instanceof InvalidRequestError) {
    return problemOf(
      'invalid_request',
      exception.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  if (
    exception instanceof HttpException &&
    isClientErrorStatus(exception.getStatus())
  ) {
    return clientErrorProblemOf(exception.getStatus());
  }
  return problemOf('internal_error');
}
