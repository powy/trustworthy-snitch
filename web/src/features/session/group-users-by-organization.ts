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
  return users.reduce<OrganizationUsers[]>((groups, user) => {
    const known = groups.find(
      (group) => group.organizationName === user.organizationName,
    );
    if (known === undefined) {
      return [
        ...groups,
        { organizationName: user.organizationName, users: [user] },
      ];
    }
    return groups.map((group) =>
      group === known ? { ...group, users: [...group.users, user] } : group,
    );
  }, []);
}
