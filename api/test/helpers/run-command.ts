import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const apiRoot = fileURLToPath(new URL('../../', import.meta.url));

export const COMMAND_TIMEOUT_MS = 30_000;

export type CommandResult = {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

// Runs the built command dist/cli/<name>.js with its arguments, as `node`
// would from a script. The script is named by its full path, so that a test
// may choose the folder the command runs from.
export function runCommand(
  name:
    | 'db-migrate'
    | 'seed'
    | 'reset'
    | 'demo-load'
    | 'extraction-prompt'
    | 'extraction-check'
    | 'extraction-record',
  commandArguments: readonly string[],
  env: { databaseUrl: string; dataDir: string },
  options: {
    cwd?: string;
    env?: Readonly<Record<string, string>>;
  } = {},
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const scriptAndArguments = [
      `${apiRoot}dist/cli/${name}.js`,
      ...commandArguments,
    ];
    const child = spawn(process.execPath, scriptAndArguments, {
      cwd: options.cwd ?? apiRoot,
      env: {
        ...process.env,
        DATABASE_URL: env.databaseUrl,
        DATA_DIR: env.dataDir,
        // A developer's shell must not turn a test into a model call.
        EXTRACTOR: 'replay',
        ...options.env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, COMMAND_TIMEOUT_MS);
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, stdout, stderr, timedOut });
    });
  });
}
