import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const apiRoot = fileURLToPath(new URL('../', import.meta.url));
const startTimeoutMs = 15_000;

type RunResult = { exitCode: number | null; stderr: string; timedOut: boolean };

function runEntryPointWithout(variable: string): Promise<RunResult> {
  const env: NodeJS.ProcessEnv = { ...process.env, API_PORT: '0' };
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
});
