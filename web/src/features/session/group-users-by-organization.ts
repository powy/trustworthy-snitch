import type { SelectableUserResponse } from '@/lib/api';

export type SelectableUser = SelectableUserResponse;

export type OrganizationUsers = {
  organizationName: string;
  users: SelectableUser[];
};

// Groups in order of first appearance, users kept in the order received.
export function groupUsersByOrganization(
  _users: readonly SelectableUser[],
): OrganizationUsers[] {
  throw new Error('not implemented');
}
