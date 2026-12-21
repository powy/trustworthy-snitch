import { isValidShareRecipient } from './item-share.js';

const ITEM = { organizationId: 'org-gamma' };
const SHARER_ID = 'user-sharer';

describe('isValidShareRecipient', () => {
  it('SHARE-R2: a missing recipient is refused', () => {
    expect(isValidShareRecipient(null, ITEM, SHARER_ID)).toBe(false);
  });

  it('SHARE-R2: a recipient of another organization is refused', () => {
    const recipient = { id: 'user-other', organizationId: 'org-delta' };

    expect(isValidShareRecipient(recipient, ITEM, SHARER_ID)).toBe(false);
  });

  it('SHARE-R2: the sharer themself is refused', () => {
    const recipient = { id: SHARER_ID, organizationId: 'org-gamma' };

    expect(isValidShareRecipient(recipient, ITEM, SHARER_ID)).toBe(false);
  });

  it('SHARE-R2: a colleague of the item’s organization is valid', () => {
    const recipient = { id: 'user-colleague', organizationId: 'org-gamma' };

    expect(isValidShareRecipient(recipient, ITEM, SHARER_ID)).toBe(true);
  });
});
