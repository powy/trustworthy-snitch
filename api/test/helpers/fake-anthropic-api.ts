import { createServer, type Server } from 'node:http';

export type RecordedRequest = Readonly<{
  method: string;
  path: string;
  headers: Readonly<Record<string, string | string[] | undefined>>;
  body: unknown;
}>;

// What the server answers to one request: a status and a JSON body, or
// nothing at all (the request stays open, for the timeout case).
export type ScriptedAnswer =
  | Readonly<{ status: number; body: unknown }>
  | Readonly<{ neverAnswers: true }>;

export function messageAnswer(
  text: string,
  usage: Readonly<{ inputTokens: number; outputTokens: number }>,
  model = 'test-model',
): ScriptedAnswer {
  return {
    status: 200,
    body: {
      id: 'msg_test',
      type: 'message',
      role: 'assistant',
      model,
      content: [{ type: 'text', text }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: {
        input_tokens: usage.inputTokens,
        output_tokens: usage.outputTokens,
      },
    },
  };
}

export function errorAnswer(status: number, errorType: string): ScriptedAnswer {
  return {
    status,
    body: { type: 'error', error: { type: errorType, message: 'invented' } },
  };
}

export type FakeAnthropicApi = Readonly<{
  baseUrl: string;
  requests: RecordedRequest[];
  close(): Promise<void>;
}>;

// A local stand-in for the Anthropic API on 127.0.0.1, port chosen by the
// system. Each request takes the next scripted answer, the last one repeats.
export async function startFakeAnthropicApi(
  answers: readonly ScriptedAnswer[],
): Promise<FakeAnthropicApi> {
  const requests: RecordedRequest[] = [];
  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      requests.push({
        method: request.method ?? '',
        path: request.url ?? '',
        headers: request.headers,
        body: text === '' ? null : JSON.parse(text),
      });
      const answer = answers[Math.min(requests.length, answers.length) - 1];
      if (answer === undefined || 'neverAnswers' in answer) {
        return;
      }
      response.writeHead(answer.status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(answer.body));
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the fake Anthropic API has no port');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
