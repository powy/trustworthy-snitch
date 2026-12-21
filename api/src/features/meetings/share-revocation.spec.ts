import { randomUUID } from 'node:crypto';
import { canRevokeMeetingShare } from './share-revocation.js';

describe('canRevokeMeetingShare', () => {
  it('MEET-R13: the owner of the meeting may revoke one of its shares', () => {
    const ownerId = randomUUID();

    expect(canRevokeMeetingShare({ id: ownerId }, { ownerId })).toBe(true);
  });

  it('MEET-R13: another user may not revoke a share', () => {
    expect(
      canRevokeMeetingShare({ id: randomUUID() }, { ownerId: randomUUID() }),
    ).toBe(false);
  });
});
