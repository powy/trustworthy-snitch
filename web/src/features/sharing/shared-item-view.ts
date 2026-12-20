export type SharedItemSource =
  { kind: 'meeting'; meetingId: string } | { kind: 'no_access' };

// SHARE-R13: what takes the place of the sources of a shared item: a link to
// the meeting when the user has access to it, else the no-access notice.
export function sharedItemSourceOf(
  _item: Readonly<{ meeting: Readonly<{ id: string | null }> }>,
): SharedItemSource {
  throw new Error('not implemented');
}
