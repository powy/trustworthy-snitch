import { resolveItemOwner, type MeetingPeople } from './owner-resolution.js';

const MEETING_OWNER_ID = 'user-meeting-owner';

function peopleOf(
  participants: ReadonlyArray<Readonly<{ userId: string; name: string }>>,
  externalParticipants: ReadonlyArray<
    Readonly<{ id: string; name: string }>
  > = [],
): MeetingPeople {
  return {
    meetingOwner: { userId: MEETING_OWNER_ID },
    participants,
    externalParticipants,
  };
}

const ismael = { userId: 'user-ismael', name: 'Ismaël Testeur' };
const jeanne = { userId: 'user-jeanne', name: 'Jeanne Testeur' };
const zoeExternal = { id: 'external-zoe', name: 'Zoé Externe' };
const albertExternal = { id: 'external-albert', name: 'Albert Externe' };

describe('resolveItemOwner: participants', () => {
  it.each([
    'ismael testeur',
    'ISMAËL  Testeur ',
    'Ismaël Testeur',
    'IsmaEl TESTEUR',
  ])(
    'EXT-R13: the full name %j gives that participant, ignoring case, accents and spaces',
    (ownerName) => {
      expect(resolveItemOwner(ownerName, peopleOf([ismael, jeanne]))).toEqual({
        kind: 'user',
        userId: 'user-ismael',
        isDefault: false,
      });
    },
  );

  it('EXT-R13: a first name alone stays free text (EXT-Q3)', () => {
    expect(resolveItemOwner('Ismaël', peopleOf([ismael, jeanne]))).toEqual({
      kind: 'name',
      name: 'Ismaël',
    });
  });

  it('EXT-R13: a first name shared by two participants stays free text', () => {
    const people = peopleOf([
      { userId: 'user-paul-martin', name: 'Paul Martin' },
      { userId: 'user-paul-durand', name: 'Paul Durand' },
    ]);

    expect(resolveItemOwner('Paul', people)).toEqual({
      kind: 'name',
      name: 'Paul',
    });
    expect(resolveItemOwner('Paul Durand', people)).toEqual({
      kind: 'user',
      userId: 'user-paul-durand',
      isDefault: false,
    });
  });
});

describe('resolveItemOwner: ambiguity and external participants', () => {
  const twinOne = { userId: 'user-twin-one', name: 'Camille Testeur' };
  const twinTwo = { userId: 'user-twin-two', name: 'camille testeur' };

  it('EXT-R13: two participants with the same full name give the external participant of that name', () => {
    const people = peopleOf(
      [twinOne, twinTwo],
      [{ id: 'external-camille', name: 'Camille Testeur' }],
    );

    expect(resolveItemOwner('Camille Testeur', people)).toEqual({
      kind: 'external',
      externalParticipantId: 'external-camille',
    });
  });

  it('EXT-R13: two participants with the same full name and no external participant of that name give free text', () => {
    const people = peopleOf([twinOne, twinTwo], [zoeExternal]);

    expect(resolveItemOwner('Camille Testeur', people)).toEqual({
      kind: 'name',
      name: 'Camille Testeur',
    });
  });

  it('EXT-R13: exactly one external participant of that name gives that external participant', () => {
    const people = peopleOf([ismael], [zoeExternal, albertExternal]);

    expect(resolveItemOwner('  zoe   externe', people)).toEqual({
      kind: 'external',
      externalParticipantId: 'external-zoe',
    });
  });

  it('EXT-R13: two external participants of that name give free text', () => {
    const people = peopleOf(
      [ismael],
      [
        { id: 'external-one', name: 'Robin Externe' },
        { id: 'external-two', name: 'ROBIN EXTERNE' },
      ],
    );

    expect(resolveItemOwner('Robin Externe', people)).toEqual({
      kind: 'name',
      name: 'Robin Externe',
    });
  });

  it('EXT-R13: a participant wins over an external participant of the same name', () => {
    const people = peopleOf(
      [ismael],
      [{ id: 'external-ismael', name: 'Ismael Testeur' }],
    );

    expect(resolveItemOwner('Ismaël Testeur', people)).toEqual({
      kind: 'user',
      userId: 'user-ismael',
      isDefault: false,
    });
  });
});

describe('resolveItemOwner: free text and default owner', () => {
  it('EXT-R13: an unnamed speaker stays free text', () => {
    expect(
      resolveItemOwner('Speaker 1', peopleOf([ismael], [zoeExternal])),
    ).toEqual({ kind: 'name', name: 'Speaker 1' });
  });

  it.each([null, '', '   '])(
    'EXT-R14: the owner %j gives the meeting owner, marked by default',
    (ownerName) => {
      expect(resolveItemOwner(ownerName, peopleOf([ismael]))).toEqual({
        kind: 'user',
        userId: MEETING_OWNER_ID,
        isDefault: true,
      });
    },
  );
});
