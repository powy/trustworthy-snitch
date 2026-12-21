import { randomUUID } from 'node:crypto';
import type {
  IncomingHttpHeaders,
  IncomingMessage,
  ServerResponse,
} from 'node:http';
import type { Params } from 'nestjs-pino';
import type { Config } from '../config/config.js';

const REQUEST_ID_HEADER = 'x-request-id';

// Headers that carry credentials never reach a log line (rule 12 of AGENTS.md).
const REDACTED_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'res.headers["set-cookie"]',
];

function createRequestId(
  _request: IncomingMessage,
  response: ServerResponse,
): string {
  // Never taken from the request: a client could forge or poison it.
  const requestId = randomUUID();
  response.setHeader(REQUEST_ID_HEADER, requestId);
  return requestId;
}

// The query string can hold names or search texts, so only the path is logged.
function pathOf(requestUrl: string | undefined): string {
  return (requestUrl ?? '').split('?')[0] ?? '';
}

// Only these request headers are logged: any other can hold a credential, or a
// query string with a name or an email (referer).
const LOGGED_REQUEST_HEADERS = [
  'host',
  'user-agent',
  'content-type',
  'content-length',
  'accept',
];

function pickLoggedHeaders(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  return Object.fromEntries(
    LOGGED_REQUEST_HEADERS.filter((name) => name in headers).map((name) => [
      name,
      headers[name],
    ]),
  );
}

export function createLoggerParams(config: Config): Params {
  return {
    pinoHttp: {
      level: config.logLevel,
      genReqId: createRequestId,
      redact: { paths: REDACTED_PATHS, remove: true },
      serializers: {
        req: (request: IncomingMessage & { id?: unknown }) => ({
          id: request.id,
          method: request.method,
          url: pathOf(request.url),
          headers: pickLoggedHeaders(request.headers),
        }),
      },
    },
  };
}
