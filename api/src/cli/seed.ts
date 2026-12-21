import { DataFileError } from '../platform/data-loading/data-files.js';
import {
  DataSourceArgumentError,
  parseDataSourceKind,
} from '../platform/data-loading/data-source.js';
import {
  DatabaseAlreadyLoadedError,
  seedDatabase,
} from '../platform/data-loading/load-data.js';
import { describeLoad } from './describe-load.js';
import { runCommand } from './run-command.js';

// `seed.js sample` or `seed.js data` (BASE-R3).
await runCommand(
  async ({ config, db }) => {
    const sourceKind = parseDataSourceKind(process.argv.slice(2));
    return describeLoad(
      await seedDatabase(
        db,
        sourceKind,
        config.dataDir,
        config.seedDemoPassword,
      ),
    );
  },
  [DataFileError, DatabaseAlreadyLoadedError, DataSourceArgumentError],
);
