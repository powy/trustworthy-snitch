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
  // The reset names the sample (BASE-D8). The data folder does not exist, so
  // that no file of a real `data/` folder is ever read by the journeys.
  const emptyFolder = mkdtempSync(join(tmpdir(), 'snitch-e2e-'));
  const env = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    DATA_DIR: join(emptyFolder, 'missing'),
  };
  const commands = [
    ['api/dist/cli/db-migrate.js'],
    ['api/dist/cli/reset.js', 'sample'],
  ];
  try {
    for (const command of commands) {
      execFileSync(process.execPath, command, {
        cwd: repositoryRoot,
        env,
        stdio: 'inherit',
      });
    }
  } finally {
    rmSync(emptyFolder, { recursive: true, force: true });
  }
}
