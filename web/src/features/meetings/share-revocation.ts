// MEET-R16: the owner of the meeting, with member access, may revoke its shares.
export function canRevokeSharesOf(
  meeting: Readonly<{
    access: 'member' | 'outside';
    owner: Readonly<{ id: string }>;
  }>,
  currentUserId: string,
): boolean {
  return meeting.access === 'member' && meeting.owner.id === currentUserId;
}
