import {
  ProviderError,
  type Completion,
  type CompletionOptions,
  type LlmProvider,
} from '../../src/features/extraction/llm/llm-provider.js';

export type FakeProviderCall = Readonly<{
  prompt: string;
  options: CompletionOptions;
}>;

// A provider that answers from a script: each call takes the next answer, the
// last one repeats; a ProviderError is thrown instead of returned.
export function createFakeLlmProvider(
  answers: ReadonlyArray<Completion | ProviderError>,
): Readonly<{ provider: LlmProvider; calls: FakeProviderCall[] }> {
  const calls: FakeProviderCall[] = [];
  const provider: LlmProvider = {
    async complete(prompt, options) {
      const answer = answers[Math.min(calls.length, answers.length - 1)];
      calls.push({ prompt, options });
      if (answer === undefined) {
        throw new Error('the fake provider has no answer');
      }
      if (answer instanceof ProviderError) {
        throw answer;
      }
      return answer;
    },
  };
  return { provider, calls };
}
