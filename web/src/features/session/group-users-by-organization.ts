import type { SelectableUserResponse } from '@/lib/api';

export type SelectableUser = SelectableUserResponse;

export type OrganizationUsers = {
  organizationName: string;
  users: SelectableUser[];
};

// Groups in order of first appearance; the users keep the order received.
export function groupUsersByOrganization(
  users: readonly SelectableUser[],
): OrganizationUsers[] {
  const usersByOrganization = new Map<string, SelectableUser[]>();
  for (const user of users) {
    const known = usersByOrganization.get(user.organizationName);
    if (known === undefined) {
      usersByOrganization.set(user.organizationName, [user]);
    } else {
      known.push(user);
    }
  }
  return Array.from(usersByOrganization, ([organizationName, groupUsers]) => ({
    organizationName,
    users: groupUsers,
  }));
}
