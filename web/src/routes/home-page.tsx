import { messages } from '@/messages/fr';

export function HomePage() {
  return (
    <section className="space-y-2">
      <h1 className="text-2xl font-semibold">{messages.home.title}</h1>
      <p className="text-muted-foreground">{messages.home.description}</p>
    </section>
  );
}
