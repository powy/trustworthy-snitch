import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type DataFileContents = {
  readonly organizations: unknown;
  readonly users: unknown;
};

// Invented organizations and users, in the shape of the data files. The
// emails carry capitals on purpose: the loader lowercases them.
export const inventedDataFiles = {
  organizations: [
    { id: 'org-test-gamma', name: 'Brasserie Test Gamma', sector: 'Boissons' },
    { id: 'org-test-delta', name: 'Atelier Test Delta', sector: null },
  ],
  users: [
    {
      id: 'user-test-g1',
      organization_id: 'org-test-gamma',
      name: 'Gisèle Testeur',
      email: 'Gisele.Testeur@Gamma-Test.example',
      title: 'Gérante',
      role: 'admin',
    },
    {
      id: 'user-test-g2',
      organization_id: 'org-test-gamma',
      name: 'Hugo Testeur',
      email: 'hugo.testeur@gamma-test.example',
      title: null,
      role: 'member',
    },
    {
      id: 'user-test-d1',
      organization_id: 'org-test-delta',
      name: 'Irène Testeur',
      email: 'irene.testeur@delta-test.example',
      title: 'Directrice',
      role: 'admin',
    },
  ],
} satisfies DataFileContents;

// A folder in the system temporary folder, removed by remove().
export async function createTempDataDir(
  files: DataFileContents | null,
): Promise<{ path: string; remove(): Promise<void> }> {
  const path = await mkdtemp(join(tmpdir(), 'snitch-data-'));
  if (files !== null) {
    await writeFile(
      join(path, 'organizations.json'),
      JSON.stringify(files.organizations),
    );
    await writeFile(join(path, 'users.json'), JSON.stringify(files.users));
  }
  return { path, remove: () => rm(path, { recursive: true, force: true }) };
}
