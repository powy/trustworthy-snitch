import { DataFileError } from '../platform/data-loading/data-files.js';
import { resetDatabase } from '../platform/data-loading/load-data.js';
import { describeLoad } from './describe-load.js';
import { runCommand } from './run-command.js';

await runCommand(
  async ({ config, db }) =>
    // Stub of the contract commit: the source argument is not read yet.
    describeLoad(await resetDatabase(db, 'sample', config.dataDir)),
  [DataFileError],
);
