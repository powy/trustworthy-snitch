import { describe, expect, it } from 'vitest';
import {
  groupUsersByOrganization,
  type SelectableUser,
} from './group-users-by-organization.ts';

function userOf(
  id: string,
  name: string,
  organizationName: string,
): SelectableUser {
  return { id, name, title: null, role: 'member', organizationName };
}

describe('groupUsersByOrganization', () => {
  it('BASE-R16: groupUsersByOrganization groups the users under their organization in the order received', () => {
    const first = userOf('u1', 'Ada Testeur', 'Organisation Test Alpha');
    const second = userOf('u2', 'Bob Testeur', 'Organisation Test Beta');
    const third = userOf('u3', 'Cleo Testeur', 'Organisation Test Alpha');
    const fourth = userOf('u4', 'Dan Testeur', 'Organisation Test Beta');

    expect(groupUsersByOrganization([first, second, third, fourth])).toEqual([
      { organizationName: 'Organisation Test Alpha', users: [first, third] },
      { organizationName: 'Organisation Test Beta', users: [second, fourth] },
    ]);
    expect(groupUsersByOrganization([])).toEqual([]);
  });
});
