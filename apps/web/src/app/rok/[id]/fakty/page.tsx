import { hasGemini } from '@film/ai';
import { counted } from '@film/core';
import { facts, notes, stops, trips } from '@film/db';
import { and, asc, eq } from 'drizzle-orm';
import Link from 'next/link';

import { confirmAllFacts, confirmFacts, makeManyFacts } from '@/actions/year';
import { Proposals } from '@/components/proposals';
import { TripPicker } from '@/components/trip-picker';
import { Act, ActionForm } from '@/components/ui';
import { proposalsOf } from '@/lib/facts';
import { ownProject, tripChoices } from '@/lib/server';

/** Fakty od AI dla wielu wyjazdów naraz i wszystkie propozycje w jednym miejscu. */
export default async function Facts({ params }: { params: Promise<{ id: string }> }) {
  const { db, project } = await ownProject((await params).id);
  const mine = and(eq(trips.projectId, project.id), eq(trips.state, 'confirmed'));
  const [choices, texts, places, rows] = await Promise.all([
    tripChoices(db, project.id),
    db.select({ id: notes.id, tripId: notes.tripId, text: notes.text }).from(notes).innerJoin(trips, eq(trips.id, notes.tripId)).where(mine),
    db.select({ id: stops.id, tripId: stops.tripId }).from(stops).innerJoin(trips, eq(trips.id, stops.tripId)).where(mine),
    db.select({ id: facts.id, tripId: facts.tripId, key: facts.key, text: facts.text, source: facts.source, state: facts.state }).from(facts).innerJoin(trips, eq(trips.id, facts.tripId)).where(and(mine, eq(facts.source, 'ai'))).orderBy(asc(facts.key)),
  ]);
  const list = choices.map((trip) => {
    const of = <T extends { tripId: string | null }>(all: readonly T[]) => all.filter((each) => each.tripId === trip.id);
    const [own, known] = [of(texts), of(rows)];
    const proposals = proposalsOf(known, of(places).map((stop) => stop.id), own);
    const done = known.filter((fact) => fact.state === 'confirmed').length;
    const info = [own.length > 0 ? counted(own.length, 'notatka', 'notatki', 'notatek') : 'bez notatek', ...(proposals.length > 0 ? [`propozycje AI: ${proposals.length}`] : []), ...(done > 0 ? [`zatwierdzone z AI: ${done}`] : [])].join(', ');
    return { trip, proposals, choice: { ...trip, info }, fresh: own.length > 0 && known.length === 0 };
  });
  const waiting = list.filter((each) => each.proposals.length > 0);
  const total = waiting.reduce((sum, each) => sum + each.proposals.length, 0);
  return (
    <div className="space-y-6">
      <h1>Fakty dla lektora</h1>
      <section className="card p-5">
        <h2 className="mb-1">Ułóż fakty dla wielu wyjazdów</h2>
        <p className="hint mb-4">AI ubierze luźne notatki w zdania i dołoży ciekawostki o odwiedzonych miejscach. Na początku zaznaczone są wyjazdy z notatkami, dla których AI jeszcze nic nie ułożyło. Ponowne układanie wymienia tylko niezatwierdzone propozycje.</p>
        {choices.length === 0 ? <p>Najpierw potwierdź przynajmniej jeden wyjazd.</p> : hasGemini() ? (
          <ActionForm action={makeManyFacts.bind(null, project.id)} submit="Ułóż fakty z AI">
            <TripPicker label="Wybrane wyjazdy" trips={list.map((each) => each.choice)} value={list.filter((each) => each.fresh).map((each) => each.trip.id)} open />
          </ActionForm>
        ) : <p>AI potrzebuje klucza GEMINI_API_KEY w pliku .env.</p>}
      </section>
      {total > 0 ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-3"><h2>Propozycje AI ({total})</h2><Act className="btn ml-auto" run={confirmAllFacts.bind(null, project.id)} ask={`Zatwierdzić wszystkie propozycje (${total}) ze wszystkich wyjazdów?`}>Zatwierdź wszystkie</Act></div>
          <p className="hint">Do filmu trafi tylko to, co zatwierdzisz. Ciekawostki o miejscach to wiedza AI, nie Twoje notatki, więc sprawdź je najpierw.</p>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            {waiting.map(({ trip, proposals }) => (
              <article key={trip.id} className="card p-5">
                <div className="flex flex-wrap items-center gap-3"><div className="min-w-0"><h3><Link href={`/rok/${project.id}/wyjazd/${trip.id}`} className="hover:underline">{trip.title}</Link></h3><p className="text-sm text-soft">{trip.when}</p></div><Act className="btn ml-auto" run={confirmFacts.bind(null, trip.id)}>Zatwierdź wyjazd ({proposals.length})</Act></div>
                <Proposals projectId={project.id} items={proposals} />
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
