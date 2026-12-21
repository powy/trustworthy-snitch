import { extractorOutputJsonSchema } from '../../../platform/extraction-output/extractor-output-json-schema.js';
import { createFakeLlmProvider } from '../../../../test/helpers/fake-llm-provider.js';
import {
  TRANSCRIPT_CLOSING_MARKER,
  TRANSCRIPT_OPENING_MARKER,
  buildExtractionPrompt,
} from '../extraction-prompt.js';
import { ExtractorFailure, type ExtractionInput } from '../extractor.js';
import { createLlmExtractor } from './llm-extractor.js';
import { ProviderError, type Completion } from './llm-provider.js';

const MEETING_ID = 'meeting-id-for-the-log-test';
const TURN_TEXTS = [
  'Je prépare la fiche des fournisseurs de houblon.',
  'Nous brasserons la saison rousse en avril.',
];
const ANSWER_ITEM_TEXT = 'Transmettre la fiche des fournisseurs de houblon';

const input: ExtractionInput = {
  meetingId: MEETING_ID,
  attempt: 1,
  meetingStartedAt: new Date('2026-03-02T09:00:00Z'),
  organizationLanguage: 'fr',
  turns: [
    { index: 0, speaker: 'Ismaël Testeur', text: TURN_TEXTS[0] ?? '' },
    { index: 1, speaker: 'Hugo Testeur', text: TURN_TEXTS[1] ?? '' },
  ],
};

const answerOutput = {
  formatVersion: 1,
  items: [
    {
      type: 'action',
      text: ANSWER_ITEM_TEXT,
      owner: 'Ismaël Testeur',
      sourceTurns: [0],
    },
  ],
};

function completionOf(text: string): Completion {
  return { text, stopReason: 'end_turn', inputTokens: 1234, outputTokens: 56 };
}

const validCompletion = completionOf(JSON.stringify(answerOutput));

function capturedLogger() {
  const lines: string[] = [];
  return {
    lines,
    logger: {
      log: (message: string) => lines.push(message),
      error: (message: string) => lines.push(message),
    },
  };
}

function extractorOver(
  answers: ReadonlyArray<Completion | ProviderError>,
  overrides: { maxOutputTokens?: number } = {},
) {
  const fake = createFakeLlmProvider(answers);
  const captured = capturedLogger();
  const waits: number[] = [];
  const extractor = createLlmExtractor(fake.provider, {
    model: 'test-model',
    maxOutputTokens: overrides.maxOutputTokens ?? 1500,
    logger: captured.logger,
    retryDelaysMs: [1000, 2000],
    wait: async (ms) => {
      waits.push(ms);
    },
  });
  return { extractor, fake, lines: captured.lines, waits };
}

describe('createLlmExtractor', () => {
  it('LLM-R3: the model receives the EXT prompt with the compact transcript', async () => {
    const { extractor, fake } = extractorOver([validCompletion]);

    await extractor.extract(input);

    expect(extractor.name).toBe('llm');
    expect(extractor.model).toBe('test-model');
    const prompt = fake.calls[0]?.prompt ?? '';
    expect(fake.calls).toHaveLength(1);
    expect(prompt).toBe(
      buildExtractionPrompt({
        meetingStartedAt: input.meetingStartedAt,
        organizationLanguage: 'fr',
        turns: input.turns,
      }),
    );
    const lines = prompt.split('\n');
    const block = lines.slice(
      lines.indexOf(TRANSCRIPT_OPENING_MARKER) + 1,
      lines.lastIndexOf(TRANSCRIPT_CLOSING_MARKER),
    );
    expect(block).toEqual([
      `[0] Ismaël Testeur: ${TURN_TEXTS[0]}`,
      `[1] Hugo Testeur: ${TURN_TEXTS[1]}`,
    ]);
    expect(block.join('\n')).not.toContain('{');
  });

  it('LLM-R4: the answer is returned as untrusted JSON for the run to validate', async () => {
    const valid = extractorOver([validCompletion]);
    const notJson = extractorOver([completionOf('not json')]);

    const validResult = await valid.extractor.extract(input);
    const notJsonResult = await notJson.extractor.extract(input);

    expect(validResult.output).toEqual(answerOutput);
    expect(notJsonResult.output).toBeNull();
  });

  it('LLM-R6: the extractor returns the token counts of the provider', async () => {
    const { extractor } = extractorOver([validCompletion]);

    const result = await extractor.extract(input);

    expect(result.usage).toEqual({ inputTokens: 1234, outputTokens: 56 });
  });

  it('LLM-R7: the provider is asked for the configured output tokens and the output schema', async () => {
    const { extractor, fake } = extractorOver([validCompletion], {
      maxOutputTokens: 777,
    });

    await extractor.extract(input);

    expect(fake.calls[0]?.options.maxOutputTokens).toBe(777);
    expect(fake.calls[0]?.options.outputSchema).toBe(extractorOutputJsonSchema);
  });

  it('LLM-R9: spent retries end in provider_unavailable, a refusal in provider_error', async () => {
    const unavailable = extractorOver([new ProviderError('unavailable')]);
    const refused = extractorOver([new ProviderError('refused')]);

    const unavailableFailure = await unavailable.extractor
      .extract(input)
      .catch((error: unknown) => error);
    const refusedFailure = await refused.extractor
      .extract(input)
      .catch((error: unknown) => error);

    expect(unavailableFailure).toBeInstanceOf(ExtractorFailure);
    expect(unavailableFailure).toMatchObject({ code: 'provider_unavailable' });
    expect(unavailable.fake.calls).toHaveLength(3);
    expect(unavailable.waits).toEqual([1000, 2000]);
    expect(refusedFailure).toBeInstanceOf(ExtractorFailure);
    expect(refusedFailure).toMatchObject({ code: 'provider_error' });
    expect(refused.fake.calls).toHaveLength(1);
    expect(refused.waits).toEqual([]);
  });

  it('LLM-R10: the log lines say why the model stopped and with which HTTP status a call failed', async () => {
    const cut = extractorOver([
      { ...completionOf('{"formatVersion":'), stopReason: 'max_tokens' },
    ]);
    const refused = extractorOver([new ProviderError('refused', 401)]);

    await cut.extractor.extract(input);
    await refused.extractor.extract(input).catch(() => undefined);

    expect(cut.lines[0]).toMatch(/, stop reason max_tokens$/);
    expect(refused.lines).toEqual([
      `llm call for meeting ${MEETING_ID} failed: provider_error (status 401)`,
    ]);
  });

  it('LLM-R10: the log lines carry ids, durations and tokens, never the prompt, the answer or a turn', async () => {
    const success = extractorOver([validCompletion]);
    const retried = extractorOver([
      new ProviderError('unavailable'),
      validCompletion,
    ]);
    const failed = extractorOver([new ProviderError('refused')]);

    await success.extractor.extract(input);
    await retried.extractor.extract(input);
    await failed.extractor.extract(input).catch(() => undefined);

    expect(success.lines).toHaveLength(1);
    expect(success.lines[0]).toMatch(
      new RegExp(
        `llm call for meeting ${MEETING_ID} answered in \\d+ ms: 1234 input tokens, 56 output tokens`,
      ),
    );
    expect(retried.lines[0]).toBe(
      `llm call for meeting ${MEETING_ID} unavailable, retry 1 in 1000 ms`,
    );
    expect(failed.lines).toEqual([
      `llm call for meeting ${MEETING_ID} failed: provider_error`,
    ]);
    const everyLine = [...success.lines, ...retried.lines, ...failed.lines];
    const prompt = success.fake.calls[0]?.prompt ?? '';
    for (const forbidden of [
      ...TURN_TEXTS,
      ANSWER_ITEM_TEXT,
      'Ismaël Testeur',
      'Hugo Testeur',
      validCompletion.text,
      prompt.slice(0, 40),
    ]) {
      for (const line of everyLine) {
        expect(line).not.toContain(forbidden);
      }
    }
  });
});
