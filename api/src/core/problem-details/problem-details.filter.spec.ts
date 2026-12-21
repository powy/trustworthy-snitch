import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { Logger, PinoLogger } from 'nestjs-pino';
import { ProblemDetailsFilter } from './problem-details.filter.js';

function createFilterWithCapturedLogs() {
  const loggedLines: string[] = [];
  const destination = {
    write: (line: string) => {
      loggedLines.push(line);
    },
  };
  const pinoLogger = new PinoLogger({
    pinoHttp: [{ level: 'error' }, destination],
  });
  const filter = new ProblemDetailsFilter(new Logger(pinoLogger, {}));
  return { filter, loggedLines };
}

function createHttpHost() {
  const response = {
    status: () => response,
    type: () => response,
    json: () => response,
  };
  return new ExecutionContextHost([{}, response]);
}

describe('ProblemDetailsFilter', () => {
  it('BASE-R13: an unexpected error is logged once, with a message, the filter as context, and never the error message', () => {
    const { filter, loggedLines } = createFilterWithCapturedLogs();

    filter.catch(new Error('secret detail zq81'), createHttpHost());

    expect(loggedLines).toHaveLength(1);
    const loggedLine: unknown = JSON.parse(loggedLines[0]);
    expect(loggedLine).toMatchObject({
      msg: 'request failed',
      context: 'ProblemDetailsFilter',
      errorName: 'Error',
    });
    expect(loggedLines[0]).not.toContain('secret detail zq81');
  });
});
