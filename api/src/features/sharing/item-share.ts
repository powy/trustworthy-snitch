export type ShareRecipient = Readonly<{ id: string; organizationId: string }>;

// SHARE-R2: a recipient is valid when it exists (not null), belongs to the
// item's organization, and is not the sharer.
export function isValidShareRecipient(
  recipient: ShareRecipient | null,
  item: Readonly<{ organizationId: string }>,
  sharerId: string,
): boolean {
  if (recipient === null) {
    return false;
  }
  return (
    recipient.organizationId === item.organizationId &&
    recipient.id !== sharerId
  );
}
