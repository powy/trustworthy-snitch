import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const apiRoot = fileURLToPath(new URL('../../', import.meta.url));
const START_TIMEOUT_MS = 20_000;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port =
        typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function hasExited(child: ChildProcess): boolean {
  return child.exitCode !== null || child.signalCode !== null;
}

async function waitUntilHealthy(baseUrl: string, child: ChildProcess) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline && !hasExited(child)) {
    try {
      const response = await fetch(`${baseUrl}/api/healthz`);
      if (response.status === 200) {
        return;
      }
    } catch {
      // The server is not listening yet.
    }
    await delay(100);
  }
  throw new Error('the API process did not become healthy');
}

export type ChildApi = Readonly<{
  baseUrl: string;
  // Everything the process wrote to its standard output and error so far.
  output: () => string;
  // Stops the process and waits until it has closed.
  stop: () => Promise<void>;
}>;

// The built API (dist/main.js) as a child process, as it runs in production.
export async function startChildApi(
  env: Readonly<Record<string, string>>,
): Promise<ChildApi> {
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['dist/main.js'], {
    cwd: apiRoot,
    env: {
      ...process.env,
      API_PORT: String(port),
      EXTRACTOR: 'replay',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  try {
    await waitUntilHealthy(baseUrl, child);
  } catch (error) {
    child.kill('SIGKILL');
    throw error;
  }
  return {
    baseUrl,
    output: () => output,
    stop: async () => {
      if (hasExited(child)) {
        return;
      }
      const closed = new Promise((resolve) => child.once('close', resolve));
      child.kill('SIGTERM');
      await closed;
    },
  };
}
