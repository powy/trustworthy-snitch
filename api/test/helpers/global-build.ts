import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Vitest global setup: builds the current sources into dist/ once, so that a
// test can spawn the real entry point without running a stale build.
export default function buildApi(): void {
  const apiRoot = fileURLToPath(new URL('../../', import.meta.url));
  execFileSync('./node_modules/.bin/nest', ['build'], {
    cwd: apiRoot,
    stdio: 'inherit',
  });
}
