import { Link, Outlet } from '@tanstack/react-router';
import { SampleDataBanner } from '@/features/data-source/sample-data-banner';
import { CurrentUserBar } from '@/features/session/current-user-bar';
import { useCurrentUser } from '@/features/session/queries';
import { UserSelector } from '@/features/session/user-selector';
import { messages } from '@/messages/fr';

export function RootLayout() {
  const currentUser = useCurrentUser();

  return (
    <div className="min-h-screen">
      <SampleDataBanner />
      <header className="flex items-center justify-between border-b px-4 py-3">
        <span className="text-lg font-semibold">{messages.app.name}</span>
        {currentUser.data ? (
          <nav aria-label={messages.nav.label} className="flex gap-4">
            <Link to="/" className="underline">
              {messages.nav.meetings}
            </Link>
            <Link to="/shared-with-me" className="underline">
              {messages.nav.sharedWithMe}
            </Link>
            <Link to="/my-actions" className="underline">
              {messages.nav.myActions}
            </Link>
          </nav>
        ) : null}
        {currentUser.data ? (
          <CurrentUserBar
            userName={currentUser.data.name}
            organizationName={currentUser.data.organization.name}
          />
        ) : null}
      </header>
      <main className="p-4">
        <PageContent />
      </main>
    </div>
  );
}

function PageContent() {
  const currentUser = useCurrentUser();

  if (currentUser.isPending) {
    return <p>{messages.common.loading}</p>;
  }
  if (currentUser.isError) {
    return <p role="alert">{messages.common.loadError}</p>;
  }
  return currentUser.data === null ? <UserSelector /> : <Outlet />;
}
