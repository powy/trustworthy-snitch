import { createAnthropicProvider } from '../src/features/extraction/llm/anthropic-provider.js';
import {
  ProviderError,
  type LlmProvider,
} from '../src/features/extraction/llm/llm-provider.js';
import { extractorOutputJsonSchema } from '../src/platform/extraction-output/extractor-output-json-schema.js';
import {
  errorAnswer,
  startFakeAnthropicApi,
  type FakeAnthropicApi,
  type ScriptedAnswer,
} from './helpers/fake-anthropic-api.js';

const API_KEY = 'test-key-not-a-real-key';
const MODEL = 'test-model';
const PROMPT = 'Un prompt inventé pour le test.';
const COMPLETION_OPTIONS = {
  maxOutputTokens: 1500,
  outputSchema: extractorOutputJsonSchema,
};
const TEST_TIMEOUT_MS = 20_000;

// An answer with a thinking block and two text blocks: only the text counts.
const successBody = {
  id: 'msg_test',
  type: 'message',
  role: 'assistant',
  model: MODEL,
  content: [
    { type: 'thinking', thinking: 'réflexion inventée', signature: 'sig' },
    { type: 'text', text: '{"formatVersion":' },
    { type: 'text', text: '1,"items":[]}' },
  ],
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: { input_tokens: 321, output_tokens: 45 },
};
const successAnswer: ScriptedAnswer = { status: 200, body: successBody };

describe('the Anthropic provider, against a local server', () => {
  let api: FakeAnthropicApi | undefined;

  afterEach(async () => {
    await api?.close();
    api = undefined;
  });

  async function providerOver(
    answers: readonly ScriptedAnswer[],
    timeoutMs?: number,
  ): Promise<Readonly<{ provider: LlmProvider; server: FakeAnthropicApi }>> {
    const server = await startFakeAnthropicApi(answers);
    api = server;
    const provider = createAnthropicProvider(
      { model: MODEL, apiKey: API_KEY },
      {
        baseUrl: server.baseUrl,
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      },
    );
    return { provider, server };
  }

  async function failureOf(provider: LlmProvider): Promise<unknown> {
    return provider
      .complete(PROMPT, COMPLETION_OPTIONS)
      .then(() => null)
      .catch((error: unknown) => error);
  }

  it(
    'LLM-R7: the Anthropic provider sends the prompt with the model, the key, the token limit and the output schema',
    async () => {
      const { provider, server } = await providerOver([successAnswer]);

      const completion = await provider.complete(PROMPT, COMPLETION_OPTIONS);

      expect(server.requests).toHaveLength(1);
      const [request] = server.requests;
      expect(request?.method).toBe('POST');
      expect(request?.path.split('?')[0]).toBe('/v1/messages');
      expect(request?.headers['authorization']).toBe(`Bearer ${API_KEY}`);
      const otherHeaders = Object.entries(request?.headers ?? {}).filter(
        ([name]) => name !== 'authorization',
      );
      for (const [name, value] of otherHeaders) {
        expect(String(value), name).not.toContain(API_KEY);
      }
      expect(request?.body).toMatchObject({
        model: MODEL,
        max_tokens: 1500,
        messages: [{ role: 'user', content: PROMPT }],
        output_config: {
          format: { type: 'json_schema', schema: extractorOutputJsonSchema },
        },
      });
      expect(request?.body).not.toHaveProperty('temperature');
      expect(request?.body).not.toHaveProperty('thinking');
      expect(completion).toEqual({
        text: '{"formatVersion":1,"items":[]}',
        stopReason: 'end_turn',
        inputTokens: 321,
        outputTokens: 45,
      });
    },
    TEST_TIMEOUT_MS,
  );

  it.each([
    ['max_tokens', 'max_tokens'],
    ['refusal', 'refusal'],
    ['pause_turn', 'other'],
  ])(
    'LLM-R10: the stop reason %s of the API is reported as %s',
    async (apiStopReason, stopReason) => {
      const { provider } = await providerOver([
        {
          status: 200,
          body: { ...successBody, stop_reason: apiStopReason },
        },
      ]);

      const completion = await provider.complete(PROMPT, COMPLETION_OPTIONS);

      expect(completion.stopReason).toBe(stopReason);
    },
    TEST_TIMEOUT_MS,
  );

  it.each([
    [429, 'rate_limit_error'],
    [500, 'api_error'],
    [529, 'overloaded_error'],
  ])(
    'LLM-R9: a %i answer is unavailable, with exactly one request (no retry by the SDK)',
    async (status, errorType) => {
      const { provider, server } = await providerOver([
        errorAnswer(status, errorType),
      ]);

      const failure = await failureOf(provider);

      expect(failure).toBeInstanceOf(ProviderError);
      expect(failure).toMatchObject({ kind: 'unavailable' });
      expect(server.requests).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R9: no answer before the timeout is unavailable, with exactly one request',
    async () => {
      const { provider, server } = await providerOver(
        [{ neverAnswers: true }],
        200,
      );

      const failure = await failureOf(provider);

      expect(failure).toBeInstanceOf(ProviderError);
      expect(failure).toMatchObject({ kind: 'unavailable' });
      expect(server.requests).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it.each([
    [400, 'invalid_request_error'],
    [401, 'authentication_error'],
  ])(
    'LLM-R9: a %i answer is refused, with exactly one request',
    async (status, errorType) => {
      const { provider, server } = await providerOver([
        errorAnswer(status, errorType),
      ]);

      const failure = await failureOf(provider);

      expect(failure).toBeInstanceOf(ProviderError);
      expect(failure).toMatchObject({
        kind: 'refused',
        message: 'refused',
        status,
      });
      expect(failure).not.toHaveProperty('cause');
      expect(server.requests).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );
});
