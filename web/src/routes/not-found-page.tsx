import { Link } from '@tanstack/react-router';
import { messages } from '@/messages/fr';

export function NotFoundPage() {
  return (
    <section className="space-y-2">
      <h1 className="text-2xl font-semibold">{messages.notFound.title}</h1>
      <Link to="/" className="underline">
        {messages.notFound.backHome}
      </Link>
    </section>
  );
}
