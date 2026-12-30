import { openDb, users } from '@film/db';
import { count } from 'drizzle-orm';
import { redirect } from 'next/navigation';

import { setUp } from '@/actions/account';
import { ActionForm, Field } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Start() {
  const [known] = await (await openDb()).select({ n: count() }).from(users);
  if (known!.n > 0) redirect('/login');
  return (
    <main className="mx-auto max-w-sm px-4 py-20">
      <h1>Pierwsze uruchomienie</h1>
      <p className="hint mt-2 mb-6">Załóż konto administratora. Zostaje tylko na tym komputerze.</p>
      <ActionForm action={setUp} submit="Załóż konto">
        <Field label="E-mail"><input className="field" name="email" type="email" autoComplete="username" required /></Field>
        <Field label="Hasło" hint="Co najmniej 10 znaków."><input className="field" name="password" type="password" autoComplete="new-password" minLength={10} required /></Field>
      </ActionForm>
    </main>
  );
}
