export type MeetingPeople = Readonly<{
  meetingOwner: Readonly<{ userId: string }>;
  // Users of the meeting's organization who are in the meeting.
  participants: ReadonlyArray<Readonly<{ userId: string; name: string }>>;
  externalParticipants: ReadonlyArray<Readonly<{ id: string; name: string }>>;
}>;

export type ResolvedOwner =
  | Readonly<{ kind: 'user'; userId: string; isDefault: boolean }>
  | Readonly<{ kind: 'external'; externalParticipantId: string }>
  | Readonly<{ kind: 'name'; name: string }>;

// EXT-R13, EXT-R14. Names compare ignoring case, accents, surrounding spaces
// and repeated inner spaces. No name (null or blank) -> the meeting's owner,
// isDefault true. Exactly one participant with that full name -> that user
// (isDefault false). Else exactly one external participant -> that external.
// Else the name as given, trimmed.
export function resolveItemOwner(
  _ownerName: string | null,
  _people: MeetingPeople,
): ResolvedOwner {
  throw new Error('not implemented');
}
