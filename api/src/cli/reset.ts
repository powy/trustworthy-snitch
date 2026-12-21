import { DataFileError } from '../platform/data-loading/data-files.js';
import {
  DataSourceArgumentError,
  parseDataSourceKind,
} from '../platform/data-loading/data-source.js';
import { resetDatabase } from '../platform/data-loading/load-data.js';
import { describeLoad } from './describe-load.js';
import { runCommand } from './run-command.js';

// `reset.js sample` or `reset.js data` (BASE-R5).
await runCommand(
  async ({ config, db }) => {
    const sourceKind = parseDataSourceKind(process.argv.slice(2));
    return describeLoad(
      await resetDatabase(
        db,
        sourceKind,
        config.dataDir,
        config.seedDemoPassword,
      ),
    );
  },
  [DataFileError, DataSourceArgumentError],
);
