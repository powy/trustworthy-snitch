import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// The repository root package is CommonJS, so Playwright loads this file as
// CommonJS: __dirname is the e2e folder.
const repositoryRoot = resolve(__dirname, '..');

// Migrates the journeys' database and loads the sample data into it with the
// built commands. Reset erases the database: it is only ever the one named by
// E2E_DATABASE_URL, never DATABASE_URL.
export default function prepareDatabase(): void {
  const databaseUrl = process.env.E2E_DATABASE_URL;
  if (databaseUrl === undefined || databaseUrl === '') {
    throw new Error(
      'E2E_DATABASE_URL is not set: the journeys need a database they may erase',
    );
  }
  // A data folder that does not exist: the commands load the sample data.
  const emptyFolder = mkdtempSync(join(tmpdir(), 'snitch-e2e-'));
  const env = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    DATA_DIR: join(emptyFolder, 'missing'),
  };
  try {
    for (const command of ['db-migrate', 'reset']) {
      execFileSync(process.execPath, [`api/dist/cli/${command}.js`], {
        cwd: repositoryRoot,
        env,
        stdio: 'inherit',
      });
    }
  } finally {
    rmSync(emptyFolder, { recursive: true, force: true });
  }
}
