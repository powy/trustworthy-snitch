import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { messages } from '@/messages/fr';
import { shareCandidatesOf } from './item-share';
import { useColleagues, useItemShares, useShareItem } from './queries';

type ItemSharingProps = Readonly<{
  itemId: string;
  currentUserId: string;
}>;

// SHARE-R12: with whom the item is shared, and the control "Partager" that
// picks a colleague.
export function ItemSharing({ itemId, currentUserId }: ItemSharingProps) {
  const shares = useItemShares(itemId);
  const [isSharing, setIsSharing] = useState(false);
  const recipientNames = (shares.data ?? []).map((share) => share.name);

  return (
    <div className="space-y-1">
      {recipientNames.length > 0 ? (
        <p className="text-sm">
          {messages.sharing.sharedWith} {recipientNames.join(', ')}
        </p>
      ) : null}
      {shares.isError ? <p role="alert">{messages.common.loadError}</p> : null}
      {isSharing ? (
        <ShareItemForm
          itemId={itemId}
          currentUserId={currentUserId}
          shares={shares.data ?? []}
          onDone={() => setIsSharing(false)}
        />
      ) : (
        <Button
          type="button"
          size="xs"
          variant="outline"
          onClick={() => setIsSharing(true)}
        >
          {messages.sharing.share}
        </Button>
      )}
    </div>
  );
}

type ShareItemFormProps = Readonly<{
  itemId: string;
  currentUserId: string;
  shares: readonly Readonly<{ userId: string }>[];
  onDone: () => void;
}>;

function ShareItemForm({
  itemId,
  currentUserId,
  shares,
  onDone,
}: ShareItemFormProps) {
  const colleagues = useColleagues();
  const shareItem = useShareItem(itemId);
  const [recipientId, setRecipientId] = useState('');
  const candidates = shareCandidatesOf(
    colleagues.data ?? [],
    currentUserId,
    shares,
  );

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (recipientId !== '') {
          shareItem.mutate(recipientId, { onSuccess: onDone });
        }
      }}
    >
      <label className="block">
        {messages.sharing.recipientLabel}
        <select
          disabled={colleagues.isPending}
          className="block rounded-md border p-1"
          value={recipientId}
          onChange={(event) => setRecipientId(event.target.value)}
        >
          <option value="">{messages.sharing.chooseRecipient}</option>
          {candidates.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.name}
            </option>
          ))}
        </select>
      </label>
      {colleagues.isError ? (
        <p role="alert">{messages.common.loadError}</p>
      ) : null}
      <div className="flex gap-1">
        <Button
          type="submit"
          size="xs"
          disabled={recipientId === '' || shareItem.isPending}
        >
          {messages.sharing.confirmShare}
        </Button>
        <Button type="button" size="xs" variant="outline" onClick={onDone}>
          {messages.items.cancel}
        </Button>
      </div>
      {shareItem.isError ? (
        <p role="alert">{messages.sharing.shareError}</p>
      ) : null}
    </form>
  );
}
