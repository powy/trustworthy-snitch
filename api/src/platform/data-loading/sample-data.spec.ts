import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDataFiles } from './data-files.js';
import { SAMPLE_DATA_DIR } from './load-data.js';

describe('sample data', () => {
  it('BASE-R3: the sample data is valid: two organizations, three users each, one admin each', () => {
    const dataSet = parseDataFiles({
      organizationsJson: readFileSync(
        join(SAMPLE_DATA_DIR, 'organizations.json'),
        'utf8',
      ),
      usersJson: readFileSync(join(SAMPLE_DATA_DIR, 'users.json'), 'utf8'),
    });

    expect(dataSet.organizations).toHaveLength(2);
    for (const organization of dataSet.organizations) {
      const members = dataSet.users.filter(
        (user) => user.organizationSourceId === organization.sourceId,
      );
      expect(members).toHaveLength(3);
      expect(members.filter((user) => user.role === 'admin')).toHaveLength(1);
    }
    expect(dataSet.users).toHaveLength(6);
  });
});
