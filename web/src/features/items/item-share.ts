// SHARE-R12: the colleagues an item can still be shared with: the colleagues
// minus the current user and minus those the item is already shared with, in
// the given order.
export function shareCandidatesOf(
  _colleagues: readonly Readonly<{ id: string; name: string }>[],
  _currentUserId: string,
  _shares: readonly Readonly<{ userId: string }>[],
): { id: string; name: string }[] {
  throw new Error('not implemented');
}
