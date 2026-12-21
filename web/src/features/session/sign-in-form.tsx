import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { messages } from '@/messages/fr';
import { InvalidCredentialsError, useSampleUsers, useSignIn } from './queries';

const inputClassName = 'block w-full max-w-sm rounded-md border p-2';

export function SignInForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const signIn = useSignIn();
  const sampleUsers = useSampleUsers();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    signIn.mutate({ email, password });
  }

  const failureMessage =
    signIn.error instanceof InvalidCredentialsError
      ? messages.signIn.invalidCredentials
      : messages.signIn.error;

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{messages.signIn.title}</h1>
      <form className="space-y-3" onSubmit={submit}>
        <label className="block">
          {messages.signIn.email}
          <input
            className={inputClassName}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="block">
          {messages.signIn.password}
          <input
            className={inputClassName}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {signIn.isError ? <p role="alert">{failureMessage}</p> : null}
        <Button type="submit" disabled={signIn.isPending}>
          {messages.signIn.submit}
        </Button>
      </form>
      {sampleUsers.data !== undefined && sampleUsers.data.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-lg font-medium">
            {messages.signIn.sampleUsersTitle}
          </h2>
          <ul className="flex flex-wrap gap-3">
            {sampleUsers.data.map((user) => (
              <li key={user.email}>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEmail(user.email)}
                >
                  <span>{user.name}</span>
                  <span className="text-muted-foreground">{user.email}</span>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
