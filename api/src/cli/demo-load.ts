import { applyMigrations } from '../core/database/migrations.js';
import { DataFileError } from '../platform/data-loading/data-files.js';
import {
  DatabaseAlreadyLoadedError,
  runDemoLoad,
} from '../platform/data-loading/load-data.js';
import { runCommand } from './run-command.js';

// The command of the demo: migrations, then seed, reset or nothing (BASE-Q1).
await runCommand(
  async ({ config, db }) => {
    await applyMigrations(db);
    // Stub of the contract commit: the source argument is not read yet.
    const step = await runDemoLoad(db, 'sample', config.dataDir);
    return `Demo data load: ${step}.`;
  },
  [DataFileError, DatabaseAlreadyLoadedError],
);
