import { arcLine, counted, dateRange, daysBetween, type LngLat, TRAVEL_LABEL, TRIP_KIND_LABEL, yearStats } from '@film/core';
import { loadYear, media, people, tripPeople, trips } from '@film/db';
import { VehicleIcon } from '@film/film/vehicle';
import { and, asc, count, eq, isNull } from 'drizzle-orm';
import Link from 'next/link';

import { addTrip, confirmAll, runJob, setTripState } from '@/actions/year';
import { Act, ActionForm, CityField, Field } from '@/components/ui';
import { Upload } from '@/components/upload';
import { YearMap } from '@/components/year-map';
import { ownProject, webUrls } from '@/lib/server';

export default async function Year({ params }: { params: Promise<{ id: string }> }) {
  const { db, project } = await ownProject((await params).id);
  const [data, states, [loose], [all], who] = await Promise.all([
    loadYear(db, project.id, webUrls(), ['confirmed', 'proposed']),
    db.select({ id: trips.id, title: trips.title, state: trips.state, source: trips.source, start: trips.start, end: trips.end }).from(trips).where(eq(trips.projectId, project.id)).orderBy(asc(trips.start)),
    db.select({ n: count() }).from(media).where(and(eq(media.projectId, project.id), isNull(media.tripId), eq(media.hidden, false))),
    db.select({ n: count() }).from(media).where(eq(media.projectId, project.id)),
    // Z bazy, a nie z loadYear: tam są tylko osoby ze zgodą na imię w filmie, a tę stronę widzi tylko właściciel.
    db.select({ tripId: tripPeople.tripId, id: people.id, name: people.name }).from(tripPeople).innerJoin(people, eq(people.id, tripPeople.personId)).innerJoin(trips, eq(trips.id, tripPeople.tripId)).where(eq(trips.projectId, project.id)).orderBy(asc(people.name)),
  ]);
  const state = new Map(states.map((trip) => [trip.id, trip]));
  const waiting = states.filter((trip) => trip.state === 'proposed');
  const rejected = states.filter((trip) => trip.state === 'rejected');
  const sure = { ...data, trips: data.trips.filter((trip) => state.get(trip.id)?.state === 'confirmed') };
  const stats = yearStats(sure);
  const day = (date: string) => (Date.parse(date) - Date.UTC(project.year, 0, 1)) / 86_400_000;
  const length = day(`${project.year}-12-31`) + 1;
  const home: LngLat = [data.home.lng, data.home.lat];
  return (
    <div className="space-y-8">
      <h1>{project.title}</h1>

      {data.trips.length > 0 ? (
        <section aria-label="Oś roku">
          <div className="card overflow-x-auto p-4">
            <div className="min-w-[640px]">
              <div className="relative h-14 rounded-lg bg-sand">
                {data.trips.map((trip) => {
                  const [from, to] = [Math.max(0, day(trip.start)), Math.min(length, day(trip.end) + 1)];
                  const proposed = state.get(trip.id)?.state === 'proposed';
                  return <a key={trip.id} href={`#w-${trip.id}`} title={`${trip.title}, ${dateRange(trip.start, trip.end)}`} style={{ left: `${(from / length) * 100}%`, width: `max(10px, ${((to - from) / length) * 100}%)` }} className={`absolute inset-y-1.5 rounded-md border-2 hover:brightness-110 ${proposed ? 'border-dashed border-clay bg-sheet' : 'border-clay bg-clay'}`}><span className="sr-only">{trip.title}</span></a>;
                })}
              </div>
              <div className="mt-1.5 flex text-xs text-soft">{['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'].map((month) => <span key={month} className="flex-1">{month}</span>)}</div>
            </div>
          </div>
          {sure.trips.length > 0 ? <p className="mt-3 text-sm">{[counted(stats.trips, 'wyjazd', 'wyjazdy', 'wyjazdów'), `${counted(stats.daysAway, 'dzień', 'dni', 'dni')} poza domem`, counted(stats.km, 'kilometr', 'kilometry', 'kilometrów'), counted(stats.countries.length, 'kraj', 'kraje', 'krajów'), counted(stats.photos, 'zdjęcie', 'zdjęcia', 'zdjęć')].join(' · ')}</p> : null}
        </section>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="space-y-4">
          {waiting.length > 0 ? (
            <div className="card flex flex-wrap items-center gap-3 border-clay p-4">
              <p className="min-w-0 flex-1 text-sm">{counted(waiting.length, 'wyjazd czeka', 'wyjazdy czekają', 'wyjazdów czeka')} na sprawdzenie. Do filmu wejdą tylko potwierdzone.</p>
              <Act className="btn btn-main" run={confirmAll.bind(null, project.id)}>Potwierdź wszystkie</Act>
            </div>
          ) : null}
          {data.trips.length === 0 ? <p className="hint">{all!.n > 0 ? 'W zdjęciach nie ma wyjazdów poza okolice domu. Sprawdź, czy mają zapisane miejsce, albo dodaj wyjazd ręcznie.' : 'Wgraj zdjęcia, a wyjazdy znajdą się same po dacie i miejscu. Możesz też dodać je ręcznie.'}</p> : null}
          {data.trips.map((trip) => {
            const proposed = state.get(trip.id)?.state === 'proposed';
            const href = `/rok/${project.id}/wyjazd/${trip.id}`;
            const first = trip.legs.find((leg) => !leg.track);
            const crew = who.filter((person) => person.tripId === trip.id);
            const shots = [...trip.photos].sort((a, b) => b.score - a.score).slice(0, 3);
            return (
              <article key={trip.id} id={`w-${trip.id}`} className={`card scroll-mt-4 overflow-hidden sm:flex ${proposed ? 'border-dashed border-clay' : ''}`}>
                <Link href={href} tabIndex={-1} aria-hidden className="relative block h-36 shrink-0 bg-sand sm:h-auto sm:min-h-36 sm:w-64">
                  {/* Poza układem, żeby wysokość karty wynikała z treści, a zdjęcia zawsze wypełniały ją bez przerw. */}
                  <span className="absolute inset-0 grid auto-cols-fr grid-flow-col grid-rows-1 gap-0.5 sm:auto-rows-fr sm:grid-flow-row sm:grid-cols-2 sm:grid-rows-none">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {shots.map((photo, i) => <img key={photo.id} src={photo.url.replace('film.jpg', 'thumb.jpg')} alt="" loading="lazy" className={`h-full min-h-0 w-full min-w-0 object-cover ${i === 0 || shots.length === 2 ? 'sm:col-span-2' : ''}`} />)}
                  </span>
                </Link>
                <div className="relative flex min-w-0 flex-1 flex-col gap-2 p-4">
                  {first ? <span title={TRAVEL_LABEL[first.mode]} className="absolute top-3 right-4 text-clay"><VehicleIcon mode={first.mode} className="h-9 w-9" /></span> : null}
                  <div className={`flex flex-wrap items-baseline gap-x-3 ${first ? 'pr-12' : ''}`}><h2><Link href={href} className="hover:underline">{trip.title}</Link></h2><span className="text-sm text-soft">{dateRange(trip.start, trip.end)}, {counted(daysBetween(trip.start, trip.end), 'dzień', 'dni', 'dni')}</span></div>
                  <p className="text-sm">{trip.stops.map((stop) => stop.name).join(' → ') || 'Bez miejsca na mapie'}{first ? ` · ${TRAVEL_LABEL[first.mode]}, ${counted(first.km, 'kilometr', 'kilometry', 'kilometrów')}` : ''}</p>
                  <div className="mt-auto flex flex-wrap items-end gap-2">
                    <div className="min-w-32 flex-1 space-y-2">
                      <p className="flex flex-wrap gap-1.5">{trip.kind === 'inne' ? null : <span className="pill">{TRIP_KIND_LABEL[trip.kind]}</span>}<span className="pill">{counted(trip.photos.length, 'zdjęcie', 'zdjęcia', 'zdjęć')}</span>{trip.notes.length > 0 ? <span className="pill">{counted(trip.notes.length, 'notatka', 'notatki', 'notatek')}</span> : null}{trip.rating ? <span className="pill">ocena {trip.rating} z 5</span> : null}</p>
                      {crew.length > 0 ? <ul aria-label="Uczestnicy" className="flex flex-wrap gap-1.5">{crew.map((person) => <li key={person.id} className="pill border border-line bg-sheet">{person.name}</li>)}</ul> : null}
                    </div>
                    <div className="ml-auto flex flex-wrap justify-end gap-2">
                      {proposed ? <><Act className="btn btn-main" run={setTripState.bind(null, trip.id, 'confirmed')}>Potwierdź</Act><Act className="btn" run={setTripState.bind(null, trip.id, 'rejected')}>To nie wyjazd</Act></> : null}
                      <Link href={href} className="btn">{trip.notes.length === 0 ? 'Popraw i opisz' : 'Otwórz'}</Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
          {rejected.length > 0 ? <details className="text-sm"><summary className="text-soft">Odrzucone: {rejected.length}</summary><ul className="mt-2 space-y-1">{rejected.map((trip) => <li key={trip.id} className="flex items-center gap-3">{trip.title}, {dateRange(trip.start, trip.end)}<Act className="btn btn-quiet" run={setTripState.bind(null, trip.id, 'proposed')}>Przywróć</Act></li>)}</ul></details> : null}
        </section>

        <aside className="space-y-6">
          <Upload projectId={project.id} />
          {all!.n > 0 ? <div className="flex flex-wrap gap-2"><Act run={runJob.bind(null, project.id, 'detect')}>Szukaj wyjazdów od nowa</Act>{loose!.n > 0 ? <Link className="btn btn-quiet" href={`/rok/${project.id}/zdjecia?pokaz=bez`}>Bez wyjazdu: {loose!.n}</Link> : null}</div> : null}
          {data.trips.some((trip) => trip.stops.length > 0) ? <YearMap home={home} trips={data.trips.map((trip) => ({ id: trip.id, title: trip.title, at: trip.stops[0] ? [trip.stops[0].lng, trip.stops[0].lat] : null, lines: trip.legs.filter((leg) => !leg.track).map((leg) => arcLine(leg.from, leg.to, 40)) }))} /> : null}
          <details className="card p-5" open={all!.n === 0 && data.trips.length === 0}>
            <summary className="font-display text-lg font-semibold">Dodaj wyjazd ręcznie</summary>
            <ActionForm action={addTrip.bind(null, project.id)} submit="Dodaj wyjazd" className="mt-4 space-y-4">
              <Field label="Nazwa"><input className="field" name="title" required maxLength={160} /></Field>
              <CityField label="Dokąd" />
              <div className="grid grid-cols-2 gap-3"><Field label="Od"><input className="field" type="date" name="start" required defaultValue={`${project.year}-01-01`} /></Field><Field label="Do"><input className="field" type="date" name="end" required defaultValue={`${project.year}-01-01`} /></Field></div>
            </ActionForm>
          </details>
        </aside>
      </div>
    </div>
  );
}
