import { describe, expect, it } from 'vitest';
import { sharedItemSourceOf } from './shared-item-view.ts';

describe('sharedItemSourceOf', () => {
  it('SHARE-R13: an item whose meeting the user can open links to the meeting', () => {
    expect(sharedItemSourceOf({ meeting: { id: 'meeting-1' } })).toEqual({
      kind: 'meeting',
      meetingId: 'meeting-1',
    });
  });

  it('SHARE-R13: an item whose meeting id is null shows the no-access notice', () => {
    expect(sharedItemSourceOf({ meeting: { id: null } })).toEqual({
      kind: 'no_access',
    });
  });
});
