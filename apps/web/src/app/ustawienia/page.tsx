import { countryName, dateRange } from '@film/core';
import { homes, people, users } from '@film/db';
import { asc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';

import { addHome, addUser, changePassword, removeHome, removePerson, setConsent } from '@/actions/account';
import { AiSettings } from '@/components/ai-settings';
import { Shell } from '@/components/shell';
import { Act, ActionForm, CityField, Field } from '@/components/ui';
import { requireUser } from '@/lib/server';

export const metadata: Metadata = { title: 'Ustawienia' };

export default async function Settings() {
  const { db, user } = await requireUser();
  const [places, who, accounts] = await Promise.all([db.select().from(homes).where(eq(homes.userId, user.id)).orderBy(asc(homes.from)), db.select().from(people).where(eq(people.userId, user.id)).orderBy(asc(people.name)), user.role === 'admin' ? db.select({ id: users.id, email: users.email, role: users.role }).from(users).orderBy(asc(users.email)) : []]);
  return (
    <Shell>
      <h1 className="mb-6">Ustawienia</h1>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section className="card p-5">
            <h2>Dom</h2>
            <p className="hint mt-1 mb-4">Stąd startują trasy w filmie. Pokazuję tylko miejscowość, nigdy adres. Po przeprowadzce dodaj drugi dom z datami.</p>
            <ul className="mb-5 divide-y divide-line">
              {places.map((home) => (
                <li key={home.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="font-medium">{home.name}{home.country ? `, ${countryName(home.country)}` : ''}</span>
                  <span className="text-soft">{home.from && home.to ? dateRange(home.from, home.to) : home.from ? `od ${home.from}` : home.to ? `do ${home.to}` : 'zawsze'}</span>
                  <Act className="btn btn-quiet ml-auto" run={removeHome.bind(null, home.id)} ask={`Usunąć dom „${home.name}”?`}>Usuń</Act>
                </li>
              ))}
            </ul>
            <ActionForm action={addHome} submit="Dodaj dom" reset>
              <CityField />
              <div className="grid grid-cols-2 gap-3"><Field label="Od (opcjonalnie)"><input className="field" type="date" name="from" /></Field><Field label="Do (opcjonalnie)"><input className="field" type="date" name="to" /></Field></div>
            </ActionForm>
          </section>
          <AiSettings db={db} userId={user.id} />
        </div>
        <div className="space-y-6">
          <section className="card p-5">
            <h2>Osoby</h2>
            <p className="hint mt-1 mb-3">Bez zgody imię nie pojawi się w filmie ani w danych dla AI.</p>
            {who.length === 0 ? <p className="text-sm">Osoby dodasz przy wyjazdach.</p> : null}
            <ul className="divide-y divide-line">
              {who.map((person) => (
                <li key={person.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="font-medium">{person.name}</span><span className="text-soft">{person.consent ? 'imię w filmie' : 'bez imienia w filmie'}</span>
                  <Act className="btn ml-auto" run={setConsent.bind(null, person.id, !person.consent)}>{person.consent ? 'Ukryj imię' : 'Pokazuj imię'}</Act>
                  <Act className="btn btn-quiet" run={removePerson.bind(null, person.id)} ask={`Usunąć osobę „${person.name}” ze wszystkich wyjazdów?`}>Usuń</Act>
                </li>
              ))}
            </ul>
          </section>
          <section className="card p-5">
            <h2 className="mb-4">Hasło</h2>
            <ActionForm action={changePassword} submit="Zmień hasło" reset>
              <Field label="Obecne hasło"><input className="field" type="password" name="old" autoComplete="current-password" required /></Field>
              <Field label="Nowe hasło"><input className="field" type="password" name="password" autoComplete="new-password" minLength={10} required /></Field>
            </ActionForm>
          </section>
          {user.role === 'admin' ? (
            <section className="card p-5">
              <h2>Konta</h2>
              <ul className="my-3 space-y-1 text-sm">{accounts.map((account) => <li key={account.id}>{account.email}{account.role === 'admin' ? ' (administrator)' : ''}</li>)}</ul>
              <ActionForm action={addUser} submit="Dodaj konto" reset>
                <Field label="E-mail"><input className="field" type="email" name="email" autoComplete="off" required /></Field>
                <Field label="Hasło"><input className="field" type="password" name="password" autoComplete="new-password" minLength={10} required /></Field>
              </ActionForm>
            </section>
          ) : null}
        </div>
      </div>
    </Shell>
  );
}
