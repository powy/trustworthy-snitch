import type { DataSourceKind } from './data-files.js';

export type DemoLoadStep = 'seed' | 'reset' | 'none';

export function chooseDataSource(
  _hasDataDirOrganizationsFile: boolean,
): DataSourceKind {
  throw new Error('not implemented');
}

export function chooseDemoLoadStep(
  _loadedSource: DataSourceKind | null,
  _availableSource: DataSourceKind,
): DemoLoadStep {
  throw new Error('not implemented');
}
