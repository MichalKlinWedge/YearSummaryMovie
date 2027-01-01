import { hasGemini } from '@film/ai';
import { arcLine, dateRange, dayMonth, type LngLat, TRAVEL_LABEL, TRAVEL_MODES, TRIP_KIND_LABEL, TRIP_KINDS } from '@film/core';
import { facts, homeFor, legs, media, notes, people, stops, tripPeople, trips, tripStarts } from '@film/db';
import { and, asc, eq, ne } from 'drizzle-orm';
import { notFound } from 'next/navigation';

import { addPerson, addStop, confirmFacts, dropPerson, makeFacts, removeNote, saveTrip, setFact, setTripState, splitTrip } from '@/actions/year';
import { EditFact } from '@/components/edit-fact';
import { MediaGrid } from '@/components/media-grid';
import { Proposals } from '@/components/proposals';
import { Legs, Merge, NoteForm, Starts, Stops } from '@/components/trip-parts';
import { Act, ActionForm, CityField, Field } from '@/components/ui';
import { Upload } from '@/components/upload';
import { YearMap } from '@/components/year-map';
import { factLabel, proposalsOf } from '@/lib/facts';
import { gridItems } from '@/lib/media';
import { ownTrip } from '@/lib/server';

export default async function Trip({ params }: { params: Promise<{ id: string; trip: string }> }) {
  const { id, trip: tripId } = await params;
  const { db, user, trip, project } = await ownTrip(tripId);
  if (project.id !== id) notFound();
  const [places, rides, who, known, texts, rows, others, { items, total }, home, starts] = await Promise.all([
    db.select().from(stops).where(eq(stops.tripId, tripId)).orderBy(asc(stops.position)),
    db.select().from(legs).where(eq(legs.tripId, tripId)).orderBy(asc(legs.position)),
    db.select({ id: people.id, name: people.name, startId: tripPeople.startId }).from(tripPeople).innerJoin(people, eq(people.id, tripPeople.personId)).where(eq(tripPeople.tripId, tripId)).orderBy(asc(people.name)),
    db.select({ name: people.name }).from(people).where(eq(people.userId, user.id)),
    db.select().from(notes).where(eq(notes.tripId, tripId)).orderBy(asc(notes.date), asc(notes.createdAt)),
    db.select().from(facts).where(eq(facts.tripId, tripId)).orderBy(asc(facts.key)),
    db.select({ id: trips.id, title: trips.title, start: trips.start, end: trips.end }).from(trips).where(and(eq(trips.projectId, project.id), ne(trips.state, 'rejected'))).orderBy(asc(trips.start)),
    gridItems(db, eq(media.tripId, tripId)),
    homeFor(db, user.id, trip.start),
    db.select().from(tripStarts).where(eq(tripStarts.tripId, tripId)).orderBy(asc(tripStarts.id)),
  ]);
  const at = (leg: (typeof rides)[number], stopId: string | null) => places.find((stop) => stop.id === stopId) ?? starts.find((start) => start.id === leg.startId) ?? home;
  const point = (place: { lat: number; lng: number } | null) => (place ? ([place.lng, place.lat] as LngLat) : null);
  const lines = rides.flatMap((leg) => {
    if (leg.track) return leg.line ? [leg.line] : [];
    const [from, to] = [at(leg, leg.fromStopId), at(leg, leg.toStopId)];
    return from && to ? [arcLine(from, to, 40)] : [];
  });
  const ai = hasGemini();
  const stopIds = places.map((stop) => stop.id);
  const [proposed, settled] = [proposalsOf(rows, stopIds), rows.filter((fact) => fact.state !== 'proposed')];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1>{trip.title}</h1><span className="text-soft">{dateRange(trip.start, trip.end)}</span>
        {trip.state !== 'confirmed' ? <Act className="btn ml-auto" run={setTripState.bind(null, tripId, 'confirmed')}>Potwierdź wyjazd</Act> : null}
        {trip.state !== 'rejected' ? <Act className={`btn ${trip.state === 'confirmed' ? 'ml-auto' : ''}`} run={setTripState.bind(null, tripId, 'rejected')}>Nie pokazuj w filmie</Act> : null}
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-4">Podstawy</h2>
            <ActionForm action={saveTrip.bind(null, tripId)} submit="Zapisz">
              <Field label="Nazwa"><input className="field" name="title" defaultValue={trip.title} required maxLength={160} /></Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Od"><input className="field" type="date" name="start" defaultValue={trip.start} required /></Field>
                <Field label="Do"><input className="field" type="date" name="end" defaultValue={trip.end} required /></Field>
                <Field label="Rodzaj"><select className="field" name="kind" defaultValue={trip.kind}>{TRIP_KINDS.map((kind) => <option key={kind} value={kind}>{TRIP_KIND_LABEL[kind]}</option>)}</select></Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Twoja ocena" hint="Układa ranking i nagrody."><select className="field" name="rating" defaultValue={trip.rating ?? ''}><option value="">Bez oceny</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} z 5</option>)}</select></Field>
                <Field label="Czas w filmie"><select className="field" name="weight" defaultValue={trip.weight ?? ''}><option value="">Według długości i zdjęć</option><option value="5">Dużo</option><option value="2.5">Średnio</option><option value="0.5">Mało</option></select></Field>
              </div>
            </ActionForm>
          </section>
          <section className="card p-5">
            <h2 className="mb-1">Notatki</h2>
            <p className="hint mb-4">Lektor opowie tylko to, co tu zapiszesz, i to, co wynika z liczb.</p>
            <NoteForm tripId={tripId} answered={texts.flatMap((note) => note.question ?? [])} />
            <ul className="mt-4 divide-y divide-line">{texts.map((note) => <li key={note.id} className="flex gap-3 py-3 text-sm"><div className="min-w-0 flex-1">{note.question || note.date ? <p className="text-soft">{note.question ?? dayMonth(note.date!)}</p> : null}<p className="whitespace-pre-wrap">{note.text}</p></div><Act className="btn btn-plain btn-icon" aria-label="Usuń notatkę" run={removeNote.bind(null, tripId, note.id)} ask="Usunąć tę notatkę?">×</Act></li>)}</ul>
          </section>
          <section className="card p-5">
            <div className="mb-1 flex flex-wrap items-center gap-3"><h2>Fakty dla lektora</h2><Act className="btn ml-auto" disabled={!ai || trip.state !== 'confirmed'} title={!ai ? 'AI potrzebuje klucza GEMINI_API_KEY w pliku .env' : trip.state !== 'confirmed' ? 'Najpierw potwierdź wyjazd' : undefined} run={makeFacts.bind(null, tripId)}>Ułóż fakty z AI</Act></div>
            <p className="hint">AI ubierze luźne notatki w zdania i dołoży ciekawostki o odwiedzonych miejscach. Do filmu trafi tylko to, co zatwierdzisz.</p>
            {proposed.length > 0 ? (
              <div className="mt-4">
                <div className="flex flex-wrap items-center gap-3"><h3 className="text-base">Propozycje AI ({proposed.length})</h3><Act className="btn ml-auto" run={confirmFacts.bind(null, tripId)}>Zatwierdź wszystkie</Act></div>
                <p className="hint mt-1">Ciekawostki o miejscach to wiedza AI, nie Twoje notatki. Sprawdź je przed zatwierdzeniem.</p>
                <Proposals projectId={project.id} items={proposed} />
              </div>
            ) : null}
            {settled.length > 0 ? (
              <details className="mt-4">
                <summary className="font-medium">Zatwierdzone ({settled.filter((fact) => fact.state === 'confirmed').length})</summary>
                <p className="hint mt-1 mb-3">Odrzucony fakt nie trafi do tekstów.</p>
                <ul className="divide-y divide-line">{settled.map((fact) => <li key={fact.id} className="flex items-start gap-3 py-2 text-sm"><div className={`min-w-0 flex-1 ${fact.state === 'rejected' ? 'text-soft line-through' : ''}`}>{fact.source === 'ai' && fact.state === 'confirmed' ? <EditFact projectId={project.id} id={fact.id} text={fact.text} submit="Zapisz" /> : fact.text}</div><span className="pill">{factLabel(fact, stopIds)}</span><Act className="btn btn-quiet" run={setFact.bind(null, project.id, fact.id, fact.state === 'rejected' ? 'confirmed' : 'rejected')}>{fact.state === 'rejected' ? 'Przywróć' : 'Odrzuć'}</Act></li>)}</ul>
              </details>
            ) : null}
          </section>
        </div>
        <div className="space-y-6">
          {places.length > 0 ? <YearMap className="h-72" home={point(home)} starts={starts.map((start) => ({ title: start.name, at: [start.lng, start.lat] }))} trips={places.map((stop, i) => ({ id: stop.id, title: stop.name, at: point(stop), lines: i === 0 ? lines : [] }))} /> : null}
          <section className="card space-y-5 p-5">
            <h2>Miejsce i transport</h2>
            <Stops tripId={tripId} stops={places.map((stop) => ({ id: stop.id, name: stop.name, when: stop.from && stop.to ? dateRange(stop.from, stop.to) : '', at: `${stop.lat},${stop.lng}` }))} />
            {rides.length > 0 ? <div><h3 className="mb-2 text-base">Przejazdy</h3><Legs tripId={tripId} legs={rides.map((leg) => ({ id: leg.id, from: at(leg, leg.fromStopId)?.name ?? 'Dom', to: at(leg, leg.toStopId)?.name ?? 'Dom', mode: leg.mode, km: leg.km, track: leg.track, name: leg.name }))} /></div> : null}
            {places.length > 0 ? <Starts tripId={tripId} home={home?.name ?? 'Dom'} starts={starts.map(({ id: each, name }) => ({ id: each, name }))} people={who} /> : null}
            <ActionForm action={addStop.bind(null, tripId)} submit={places.length > 0 ? 'Dodaj postój' : 'Zapisz miejsce'} reset className="space-y-3">
              <CityField label={places.length > 0 ? 'Nowy postój' : 'Dokąd'} />
              <Field label="Środek transportu"><select className="field" name="mode" defaultValue=""><option value="">Dobierz po odległości</option>{TRAVEL_MODES.map((mode) => <option key={mode} value={mode}>{TRAVEL_LABEL[mode]}</option>)}</select></Field>
            </ActionForm>
          </section>
          <section className="card p-5">
            <h2 className="mb-3">Kto był</h2>
            {who.length > 0 ? <ul className="mb-3 flex flex-wrap gap-2">{who.map((person) => <li key={person.id} className="pill gap-1 py-1 text-sm">{person.name}<Act className="px-1 text-soft hover:text-ink" aria-label={`Usuń: ${person.name}`} run={dropPerson.bind(null, tripId, person.id)}>×</Act></li>)}</ul> : null}
            <ActionForm action={addPerson.bind(null, tripId)} submit="Dodaj osobę" reset className="flex flex-wrap items-end gap-2"><input className="field min-w-0 flex-1" name="name" list="osoby" aria-label="Imię" placeholder="Imię" maxLength={80} required /><datalist id="osoby">{known.map((person) => <option key={person.name} value={person.name} />)}</datalist></ActionForm>
          </section>
        </div>
      </div>
      <section className="space-y-4">
        <h2>Zdjęcia i klipy ({total})</h2>
        <Upload projectId={project.id} tripId={tripId} compact />
        {items.length > 0 ? <MediaGrid items={items} trips={others.map(({ id: each, title }) => ({ id: each, title }))} /> : null}
      </section>
      <section className="card grid gap-6 p-5 sm:grid-cols-2">
        <Merge tripId={tripId} others={others.filter((each) => each.id !== tripId).map((each) => ({ id: each.id, label: `${each.title}, ${dateRange(each.start, each.end)}` }))} />
        {trip.end > trip.start ? <ActionForm action={splitTrip.bind(null, tripId)} submit="Podziel" className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1"><span className="label">Podziel: nowy wyjazd od dnia</span><input className="field" type="date" name="date" min={trip.start} max={trip.end} required /></label></ActionForm> : null}
      </section>
    </div>
  );
}
