import { Button } from '@/components/ui/button';
import { messages } from '@/messages/fr';
import { groupUsersByOrganization } from './group-users-by-organization';
import { useChooseUser, useUsers } from './queries';

export function UserSelector() {
  const users = useUsers();
  const chooseUser = useChooseUser();

  if (users.isPending) {
    return <p>{messages.common.loading}</p>;
  }
  if (users.isError) {
    return <p role="alert">{messages.common.loadError}</p>;
  }

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">
          {messages.userSelector.title}
        </h1>
        <p className="text-muted-foreground">
          {messages.userSelector.description}
        </p>
      </div>
      {chooseUser.isError ? (
        <p role="alert">{messages.userSelector.chooseError}</p>
      ) : null}
      {users.data.length === 0 ? <p>{messages.userSelector.empty}</p> : null}
      {groupUsersByOrganization(users.data).map((group) => (
        <div key={group.organizationName} className="space-y-3">
          <h2 className="text-lg font-medium">{group.organizationName}</h2>
          <ul className="flex flex-wrap gap-3">
            {group.users.map((user) => (
              <li key={user.id}>
                <Button
                  variant="outline"
                  disabled={chooseUser.isPending}
                  onClick={() => chooseUser.mutate(user.id)}
                >
                  <span>{user.name}</span>
                  {user.title === null ? null : (
                    <span className="text-muted-foreground">{user.title}</span>
                  )}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
