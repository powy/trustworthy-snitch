// MEET-R13: only the meeting's owner revokes one of its shares.
export function canRevokeMeetingShare(
  user: Readonly<{ id: string }>,
  meeting: Readonly<{ ownerId: string }>,
): boolean {
  return user.id === meeting.ownerId;
}
