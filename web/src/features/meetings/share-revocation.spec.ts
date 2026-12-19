import { describe, expect, it } from 'vitest';
import { canRevokeSharesOf } from './share-revocation.ts';

describe('canRevokeSharesOf', () => {
  it('MEET-R16: the owner with member access may revoke the shares', () => {
    expect(
      canRevokeSharesOf(
        { access: 'member', owner: { id: 'owner-test-1' } },
        'owner-test-1',
      ),
    ).toBe(true);
  });

  it('MEET-R16: another member may not revoke the shares', () => {
    expect(
      canRevokeSharesOf(
        { access: 'member', owner: { id: 'owner-test-1' } },
        'member-test-2',
      ),
    ).toBe(false);
  });

  it('MEET-R16: outside access may not revoke, even with a matching identifier', () => {
    expect(
      canRevokeSharesOf(
        { access: 'outside', owner: { id: 'owner-test-1' } },
        'owner-test-1',
      ),
    ).toBe(false);
  });
});
