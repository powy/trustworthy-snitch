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

// Lower case, no accent, single spaces, no surrounding space.
function comparableName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== '')
    .join(' ');
}

// The one element of the list, or null when none or several match.
function onlyElement<Element>(elements: readonly Element[]): Element | null {
  const [first] = elements;
  return elements.length === 1 && first !== undefined ? first : null;
}

// EXT-R13, EXT-R14. Names compare ignoring case, accents, surrounding spaces
// and repeated inner spaces. No name (null or blank) -> the meeting's owner,
// isDefault true. Exactly one participant with that full name -> that user
// (isDefault false). Else exactly one external participant -> that external.
// Else the name as given, trimmed.
export function resolveItemOwner(
  ownerName: string | null,
  people: MeetingPeople,
): ResolvedOwner {
  const trimmedName = ownerName?.trim() ?? '';
  if (trimmedName === '') {
    return {
      kind: 'user',
      userId: people.meetingOwner.userId,
      isDefault: true,
    };
  }
  const wantedName = comparableName(trimmedName);
  const participant = onlyElement(
    people.participants.filter(
      (candidate) => comparableName(candidate.name) === wantedName,
    ),
  );
  if (participant !== null) {
    return { kind: 'user', userId: participant.userId, isDefault: false };
  }
  const externalParticipant = onlyElement(
    people.externalParticipants.filter(
      (candidate) => comparableName(candidate.name) === wantedName,
    ),
  );
  if (externalParticipant !== null) {
    return { kind: 'external', externalParticipantId: externalParticipant.id };
  }
  return { kind: 'name', name: trimmedName };
}
