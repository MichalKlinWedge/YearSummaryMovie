import { openDb, users } from '@film/db';
import { count } from 'drizzle-orm';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { logIn } from '@/actions/account';
import { ActionForm, Field } from '@/components/ui';
import { currentUser } from '@/lib/server';

export const metadata: Metadata = { title: 'Logowanie' };

export default async function Login() {
  if (await currentUser()) redirect('/');
  const [known] = await (await openDb()).select({ n: count() }).from(users);
  if (known!.n === 0) redirect('/start');
  return (
    <main className="mx-auto max-w-sm px-4 py-20">
      <h1 className="mb-6">Film roku</h1>
      <ActionForm action={logIn} submit="Zaloguj się">
        <Field label="E-mail"><input className="field" name="email" type="email" autoComplete="username" required autoFocus /></Field>
        <Field label="Hasło"><input className="field" name="password" type="password" autoComplete="current-password" required /></Field>
      </ActionForm>
    </main>
  );
}
