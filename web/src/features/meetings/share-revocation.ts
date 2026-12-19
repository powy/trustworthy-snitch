// MEET-R16: the owner of the meeting, with member access, may revoke its shares.
export function canRevokeSharesOf(
  _meeting: Readonly<{
    access: 'member' | 'outside';
    owner: Readonly<{ id: string }>;
  }>,
  _currentUserId: string,
): boolean {
  throw new Error('not implemented');
}
