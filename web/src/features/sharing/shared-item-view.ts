export type SharedItemSource =
  { kind: 'meeting'; meetingId: string } | { kind: 'no_access' };

// SHARE-R13: what takes the place of the sources of a shared item: a link to
// the meeting when the user has access to it, else the no-access notice.
export function sharedItemSourceOf(
  item: Readonly<{ meeting: Readonly<{ id: string | null }> }>,
): SharedItemSource {
  if (item.meeting.id === null) {
    return { kind: 'no_access' };
  }
  return { kind: 'meeting', meetingId: item.meeting.id };
}
