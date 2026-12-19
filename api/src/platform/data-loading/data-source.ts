import type { DataSourceKind } from './data-files.js';

export type DemoLoadStep = 'seed' | 'reset' | 'none';

// BASE-R3: the data folder wins when it holds organizations.json.
export function chooseDataSource(
  hasDataDirOrganizationsFile: boolean,
): DataSourceKind {
  return hasDataDirOrganizationsFile ? 'data' : 'sample';
}

// BASE-Q1: seed an empty database, reset when the source changed.
export function chooseDemoLoadStep(
  loadedSource: DataSourceKind | null,
  availableSource: DataSourceKind,
): DemoLoadStep {
  if (loadedSource === null) {
    return 'seed';
  }
  return loadedSource === availableSource ? 'none' : 'reset';
}
