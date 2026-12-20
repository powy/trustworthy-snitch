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
    const step = await runDemoLoad(db, config.dataDir, config.seedDemoPassword);
    return `Demo data load: ${step}.`;
  },
  [DataFileError, DatabaseAlreadyLoadedError],
);
