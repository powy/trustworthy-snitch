import { applyMigrations } from '../core/database/migrations.js';
import { DataFileError } from '../platform/data-loading/data-files.js';
import {
  DataSourceArgumentError,
  DemoLoadRefusedError,
  parseDataSourceKind,
} from '../platform/data-loading/data-source.js';
import {
  DatabaseAlreadyLoadedError,
  runDemoLoad,
} from '../platform/data-loading/load-data.js';
import { runCommand } from './run-command.js';

// The command of the demo, `demo-load.js sample` or `demo-load.js data`:
// migrations, then seed, reset or nothing (BASE-Q1). The source is checked
// first, so a wrong name changes nothing, not even the tables.
await runCommand(
  async ({ config, db }) => {
    const sourceKind = parseDataSourceKind(process.argv.slice(2));
    await applyMigrations(db);
    const step = await runDemoLoad(
      db,
      sourceKind,
      config.dataDir,
      config.seedDemoPassword,
    );
    return `Demo data load: ${step}.`;
  },
  [
    DataFileError,
    DatabaseAlreadyLoadedError,
    DataSourceArgumentError,
    DemoLoadRefusedError,
  ],
);
