import { describe, expect, it } from 'vitest';
import { shareCandidatesOf } from './item-share.ts';

const COLLEAGUES = [
  { id: 'user-a', name: 'Alice Testeur' },
  { id: 'user-b', name: 'Bruno Testeur' },
  { id: 'user-c', name: 'Chloé Testeur' },
  { id: 'user-d', name: 'Denis Testeur' },
];

describe('shareCandidatesOf', () => {
  it('SHARE-R12: when nothing is shared, every colleague but the current user is a candidate', () => {
    expect(shareCandidatesOf(COLLEAGUES, 'user-b', [])).toEqual([
      COLLEAGUES[0],
      COLLEAGUES[2],
      COLLEAGUES[3],
    ]);
  });

  it('SHARE-R12: the users the item is already shared with are not candidates', () => {
    expect(
      shareCandidatesOf(COLLEAGUES, 'user-a', [
        { userId: 'user-c' },
        { userId: 'user-d' },
      ]),
    ).toEqual([COLLEAGUES[1]]);
  });

  it('SHARE-R12: when the current user is not in the list, only the shared users are removed', () => {
    expect(
      shareCandidatesOf(COLLEAGUES, 'user-unknown', [{ userId: 'user-b' }]),
    ).toEqual([COLLEAGUES[0], COLLEAGUES[2], COLLEAGUES[3]]);
  });

  it('SHARE-R12: the order of the colleagues is kept and the inputs are not changed', () => {
    const reversed = [...COLLEAGUES].reverse();
    const snapshot = structuredClone(reversed);

    expect(
      shareCandidatesOf(reversed, 'user-b', [{ userId: 'user-d' }]).map(
        ({ id }) => id,
      ),
    ).toEqual(['user-c', 'user-a']);
    expect(reversed).toEqual(snapshot);
  });

  it('SHARE-R12: nobody is a candidate when everyone is excluded', () => {
    expect(
      shareCandidatesOf(
        [{ id: 'user-a', name: 'Alice Testeur' }],
        'user-a',
        [],
      ),
    ).toEqual([]);
  });
});
