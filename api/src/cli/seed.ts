import { DataFileError } from '../platform/data-loading/data-files.js';
import {
  DatabaseAlreadyLoadedError,
  seedDatabase,
} from '../platform/data-loading/load-data.js';
import { describeLoad } from './describe-load.js';
import { runCommand } from './run-command.js';

await runCommand(
  async ({ config, db }) =>
    describeLoad(
      await seedDatabase(db, config.dataDir, config.seedDemoPassword),
    ),
  [DataFileError, DatabaseAlreadyLoadedError],
);
