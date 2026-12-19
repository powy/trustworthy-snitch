// MEET-R13: only the meeting's owner revokes one of its shares.
export function canRevokeMeetingShare(
  _user: Readonly<{ id: string }>,
  _meeting: Readonly<{ ownerId: string }>,
): boolean {
  throw new Error('not implemented');
}
