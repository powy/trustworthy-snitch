import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDataFiles } from '../data-loading/data-files.js';
import { SAMPLE_DATA_DIR } from '../data-loading/load-data.js';

const README_PATH = join(SAMPLE_DATA_DIR, '..', 'README.md');

describe('the README', () => {
  it('AUTH-R12: the README gives the demonstration password and the emails of the sample users', () => {
    const readme = readFileSync(README_PATH, 'utf8');
    const { users } = parseDataFiles({
      organizationsJson: readFileSync(
        join(SAMPLE_DATA_DIR, 'organizations.json'),
        'utf8',
      ),
      usersJson: readFileSync(join(SAMPLE_DATA_DIR, 'users.json'), 'utf8'),
    });

    expect(users.length).toBeGreaterThan(0);
    expect(readme).toContain('demo-password');
    expect(readme).toContain('SEED_DEMO_PASSWORD');
    for (const user of users) {
      expect(readme, user.email).toContain(user.email);
    }
  });
});
