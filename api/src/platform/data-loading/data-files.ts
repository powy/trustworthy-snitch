export type DataSourceKind = 'sample' | 'data';

export type OrganizationRecord = Readonly<{
  sourceId: string;
  name: string;
  sector: string | null;
}>;

export type UserRecord = Readonly<{
  sourceId: string;
  organizationSourceId: string;
  name: string;
  email: string;
  title: string | null;
  role: 'admin' | 'member';
}>;

export type DataSet = Readonly<{
  organizations: readonly OrganizationRecord[];
  users: readonly UserRecord[];
}>;

// Names the file and the field, never a value of the file.
export class DataFileError extends Error {
  constructor(
    readonly fileName: string,
    readonly fieldPath: string | null,
    reason: string,
  ) {
    super(
      fieldPath === null
        ? `${fileName}: ${reason}`
        : `${fileName}: ${fieldPath}: ${reason}`,
    );
    this.name = 'DataFileError';
  }
}

export function parseDataFiles(_files: {
  organizationsJson: string;
  usersJson: string;
}): DataSet {
  throw new Error('not implemented');
}
