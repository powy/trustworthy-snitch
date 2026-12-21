import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  createEmptyTestDatabase,
  type TestDatabase,
} from './helpers/test-database.js';

const apiRoot = fileURLToPath(new URL('../', import.meta.url));
const startTimeoutMs = 15_000;
// A valid port: an API_PORT of 0 is itself a configuration error.
const unusedPort = '48731';

type RunResult = { exitCode: number | null; stderr: string; timedOut: boolean };

// Runs the built entry point until it stops by itself, or kills it after the
// timeout: a process that started and listens is reported as timed out.
function runEntryPoint(env: NodeJS.ProcessEnv): Promise<RunResult> {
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
  return runEntryPoint(env);
}

describe('startup', () => {
  let emptyDatabase: TestDatabase | undefined;

  afterEach(async () => {
    await emptyDatabase?.drop();
    emptyDatabase = undefined;
  });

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
    'the API process stops by itself, without success, on a database whose migrations were not applied',
    async () => {
      emptyDatabase = await createEmptyTestDatabase();

      const result = await runEntryPoint({
        ...process.env,
        API_PORT: '0',
        DATABASE_URL: emptyDatabase.url,
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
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
