import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { toProblemDetails } from './problem-details.js';

const INTERNAL_ERROR_STATUS = 500;

// The message of an unexpected error can hold a secret or a text of a meeting
// (rule 12 of AGENTS.md): the log keeps the error type and where it was thrown.
function describeFailure(exception: unknown): {
  errorName: string;
  thrownAt: string | undefined;
} {
  if (!(exception instanceof Error)) {
    return { errorName: typeof exception, thrownAt: undefined };
  }
  const firstFrame = exception.stack
    ?.split('\n')
    .find((line) => line.trimStart().startsWith('at '));
  return { errorName: exception.name, thrownAt: firstFrame?.trim() };
}

// The one place where an error leaves the API (BASE-R13). A 5xx is logged here
// and nowhere else, with the request id that the request logger binds.
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const problem = toProblemDetails(exception);
    if (problem.status >= INTERNAL_ERROR_STATUS) {
      request.log.error(describeFailure(exception), 'request failed');
    }
    response
      .status(problem.status)
      .type('application/problem+json')
      .json(problem);
  }
}
