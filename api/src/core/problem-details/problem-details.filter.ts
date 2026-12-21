import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import type { Logger } from 'nestjs-pino';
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
// and nowhere else, through the application logger: the request logger is
// absent when the error happens before it runs.
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const problem = toProblemDetails(exception);
    if (problem.status >= INTERNAL_ERROR_STATUS) {
      // The NestJS logger reads its last argument as the context name: without
      // it, the message would be written as the context.
      this.logger.error(
        describeFailure(exception),
        'request failed',
        ProblemDetailsFilter.name,
      );
    }
    response
      .status(problem.status)
      .type('application/problem+json')
      .json(problem);
  }
}
