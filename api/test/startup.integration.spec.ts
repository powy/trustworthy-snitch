import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const apiRoot = fileURLToPath(new URL('../', import.meta.url));
const startTimeoutMs = 15_000;
// A valid port: an API_PORT of 0 is itself a configuration error.
const unusedPort = '48731';

type RunResult = { exitCode: number | null; stderr: string; timedOut: boolean };

function runEntryPointWithout(
  variable: string,
  extraEnv: NodeJS.ProcessEnv = {},
): Promise<RunResult> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    API_PORT: '0',
    ...extraEnv,
  };
  delete env[variable];
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['dist/main.js'], {
      cwd: apiRoot,
      env,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    let timedOut = false;
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, startTimeoutMs);
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, stderr, timedOut });
    });
  });
}

describe('startup', () => {
  it(
    'BASE-R15: the API process refuses to start without DATABASE_URL and names it',
    async () => {
      const result = await runEntryPointWithout('DATABASE_URL');

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('DATABASE_URL');
    },
    startTimeoutMs + 5_000,
  );

  it(
    'LLM-R2: the API process refuses to start with EXTRACTOR=llm without LLM_API_KEY, and names it',
    async () => {
      const result = await runEntryPointWithout('LLM_API_KEY', {
        API_PORT: unusedPort,
        EXTRACTOR: 'llm',
        LLM_PROVIDER: 'anthropic',
        LLM_MODEL: 'test-model',
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('LLM_API_KEY');
    },
    startTimeoutMs + 5_000,
  );

  it(
    'LLM-R2: the API process refuses to start with EXTRACTOR=llm without LLM_PROVIDER and LLM_MODEL, and names both',
    async () => {
      const result = await runEntryPointWithout('LLM_PROVIDER', {
        API_PORT: unusedPort,
        EXTRACTOR: 'llm',
        LLM_API_KEY: 'test-key-not-a-real-key',
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('LLM_PROVIDER');
      expect(result.stderr).toContain('LLM_MODEL');
      expect(result.stderr).not.toContain('test-key-not-a-real-key');
    },
    startTimeoutMs + 5_000,
  );
});
