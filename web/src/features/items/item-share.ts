// SHARE-R12: the colleagues an item can still be shared with: the colleagues
// minus the current user and minus those the item is already shared with, in
// the given order.
export function shareCandidatesOf(
  colleagues: readonly Readonly<{ id: string; name: string }>[],
  currentUserId: string,
  shares: readonly Readonly<{ userId: string }>[],
): { id: string; name: string }[] {
  const sharedUserIds = new Set(shares.map((share) => share.userId));
  return colleagues
    .filter(
      (colleague) =>
        colleague.id !== currentUserId && !sharedUserIds.has(colleague.id),
    )
    .map(({ id, name }) => ({ id, name }));
}
