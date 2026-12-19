import { Button } from '@/components/ui/button';
import { messages } from '@/messages/fr';
import { useEndSession } from './queries';

type CurrentUserBarProps = {
  userName: string;
  organizationName: string;
};

export function CurrentUserBar({
  userName,
  organizationName,
}: CurrentUserBarProps) {
  const endSession = useEndSession();

  return (
    <div className="flex items-center gap-3">
      <span className="font-medium">{userName}</span>
      <span className="text-muted-foreground">{organizationName}</span>
      <Button
        variant="outline"
        size="sm"
        disabled={endSession.isPending}
        onClick={() => endSession.mutate()}
      >
        {messages.currentUser.changeUser}
      </Button>
      {endSession.isError ? (
        <span role="alert">{messages.currentUser.changeUserError}</span>
      ) : null}
    </div>
  );
}
