import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useRevokeShare } from '@/features/meetings/queries';
import { messages } from '@/messages/fr';

type MeetingShare = Readonly<{
  userId: string;
  name: string;
  outsideOrganization: boolean;
}>;

type MeetingSharesProps = Readonly<{
  meetingId: string;
  shares: readonly MeetingShare[];
  canRevoke: boolean;
}>;

export function MeetingShares({
  meetingId,
  shares,
  canRevoke,
}: MeetingSharesProps) {
  const revokeShare = useRevokeShare(meetingId);
  const [hasRevokeFailed, setHasRevokeFailed] = useState(false);

  function askToRevoke(share: MeetingShare) {
    if (!window.confirm(messages.meeting.revokeShareConfirm(share.name))) {
      return;
    }
    setHasRevokeFailed(false);
    revokeShare.mutate(share.userId, {
      onError: () => setHasRevokeFailed(true),
    });
  }

  return (
    <div className="space-y-2">
      <h2 className="font-semibold">{messages.meeting.shares}</h2>
      <ul aria-label={messages.meeting.shares} className="space-y-1">
        {shares.map((share) => (
          <li key={share.userId} className="flex items-center gap-2">
            <span>{share.name}</span>
            {share.outsideOrganization ? (
              <span className="rounded-md border px-2 text-sm">
                {messages.meeting.sharedOutsideOrganization}
              </span>
            ) : null}
            {canRevoke ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={revokeShare.isPending}
                onClick={() => askToRevoke(share)}
              >
                {messages.meeting.revokeShare(share.name)}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {hasRevokeFailed ? (
        <p role="alert">{messages.meeting.revokeShareError}</p>
      ) : null}
    </div>
  );
}
