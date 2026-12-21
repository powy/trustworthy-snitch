import type { DataSourceKind } from './data-files.js';

export type DemoLoadStep = 'seed' | 'reset' | 'none' | 'refuse';

// The message names the two sources and never repeats what was typed.
export class DataSourceArgumentError extends Error {
  constructor() {
    super('Name the data to load: sample or data.');
    this.name = 'DataSourceArgumentError';
  }
}

// BASE-D9: the demo never replaces the data of DATA_DIR by the sample.
export class DemoLoadRefusedError extends Error {
  constructor() {
    super(
      'The database holds the data of DATA_DIR and the demo was asked for the sample: nothing was changed. Start the demo of the data, or replace the data by the sample with reset:sample (in Docker: docker compose run --rm load node api/dist/cli/reset.js sample).',
    );
    this.name = 'DemoLoadRefusedError';
  }
}

// BASE-R3, BASE-D8: the command names its source; nothing is guessed from the
// files that happen to be there.
export function parseDataSourceKind(
  argument: string | undefined,
): DataSourceKind {
  if (argument === 'sample' || argument === 'data') {
    return argument;
  }
  throw new DataSourceArgumentError();
}

// BASE-Q1: seed an empty database; the data replaces the sample, never the
// other way round (BASE-D9).
export function chooseDemoLoadStep(
  loadedSource: DataSourceKind | null,
  requestedSource: DataSourceKind,
): DemoLoadStep {
  if (loadedSource === null) {
    return 'seed';
  }
  if (loadedSource === requestedSource) {
    return 'none';
  }
  return requestedSource === 'data' ? 'reset' : 'refuse';
}
