export type ShareRecipient = Readonly<{ id: string; organizationId: string }>;

// SHARE-R2: a recipient is valid when it exists (not null), belongs to the
// item's organization, and is not the sharer.
export function isValidShareRecipient(
  _recipient: ShareRecipient | null,
  _item: Readonly<{ organizationId: string }>,
  _sharerId: string,
): boolean {
  throw new Error('not implemented');
}
