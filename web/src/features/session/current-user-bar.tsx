import { Button } from '@/components/ui/button';
import { messages } from '@/messages/fr';
import { useSignOut } from './queries';

type CurrentUserBarProps = {
  userName: string;
  organizationName: string;
};

export function CurrentUserBar({
  userName,
  organizationName,
}: CurrentUserBarProps) {
  const signOut = useSignOut();

  return (
    <div className="flex items-center gap-3">
      <span className="font-medium">{userName}</span>
      <span className="text-muted-foreground">{organizationName}</span>
      <Button
        variant="outline"
        size="sm"
        disabled={signOut.isPending}
        onClick={() => signOut.mutate()}
      >
        {messages.currentUser.signOut}
      </Button>
      {signOut.isError ? (
        <span role="alert">{messages.currentUser.signOutError}</span>
      ) : null}
    </div>
  );
}
