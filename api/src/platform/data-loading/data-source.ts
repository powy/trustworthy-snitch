import type { DataSourceKind } from './data-files.js';

export type DemoLoadStep = 'seed' | 'reset' | 'none' | 'refuse';

// BASE-D9: the demo never replaces the data of DATA_DIR by the sample.
export class DemoLoadRefusedError extends Error {
  constructor() {
    super(
      'The database holds the data of DATA_DIR and the demo was asked for the sample: nothing was changed. Start the demo of the data, or replace the data by the sample with reset:sample (in Docker: docker compose run --rm load node api/dist/cli/reset.js sample).',
    );
    this.name = 'DemoLoadRefusedError';
  }
}

// The message names the two sources and never repeats what was typed.
export class DataSourceArgumentError extends Error {
  constructor() {
    super('Name the data to load: sample or data.');
    this.name = 'DataSourceArgumentError';
  }
}

// BASE-R3, BASE-D8: the command names its source; nothing is guessed from the
// files that happen to be there.
export function parseDataSourceKind(
  _argument: string | undefined,
): DataSourceKind {
  throw new Error('parseDataSourceKind is not implemented');
}

// BASE-Q1: seed an empty database, reset when the requested source is not the
// loaded one.
export function chooseDemoLoadStep(
  loadedSource: DataSourceKind | null,
  requestedSource: DataSourceKind,
): DemoLoadStep {
  if (loadedSource === null) {
    return 'seed';
  }
  return loadedSource === requestedSource ? 'none' : 'reset';
}
