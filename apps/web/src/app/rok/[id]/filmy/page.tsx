import { DEFAULT_VOICE, hasGemini, VOICES } from '@film/ai';
import { CONCEPT_LABEL, conceptPicks, type ConceptId, counted, SHORT_LENGTHS, THEME_LABEL, THEMES } from '@film/core';
import { films, loadYear, renders } from '@film/db';
import { desc, eq, inArray } from 'drizzle-orm';
import Link from 'next/link';

import { createFilm, createShort } from '@/actions/film';
import { runJob } from '@/actions/year';
import { FilmOptions } from '@/components/film-options';
import { TripPicker } from '@/components/trip-picker';
import { Act, ActionForm, Field } from '@/components/ui';
import { ownProject, tripChoices, webUrls } from '@/lib/server';

const ScenarioName = () => <Field label="Nazwa scenariusza" hint="Zobaczysz ją na liście i na początku filmu. Puste pole: taka jak tytuł filmu."><input className="field" name="name" maxLength={160} /></Field>;

export default async function Films({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pomysl?: string }> }) {
  const { db, project } = await ownProject((await params).id);
  const { pomysl } = await searchParams;
  const [data, list, choices] = await Promise.all([loadYear(db, project.id, webUrls()), db.select().from(films).where(eq(films.projectId, project.id)).orderBy(desc(films.updatedAt)), tripChoices(db, project.id)]);
  const ready = list.length > 0 ? await db.select({ filmId: renders.filmId, state: renders.state }).from(renders).where(inArray(renders.filmId, list.map((film) => film.id))) : [];
  const names = new Map(data.trips.map((trip) => [trip.id, trip.title]));
  const picks = data.trips.length === 0 ? [] : (project.concepts?.picks ?? conceptPicks(data));
  const chosen = picks.find((pick) => pick.id === pomysl) ?? picks[0];
  return (
    <div className="space-y-10">
      {list.length > 0 ? (
        <section>
          <h1>Zapisane scenariusze</h1>
          <p className="hint mt-1 mb-4">Każdy ma własne wyjazdy, teksty, lektora, muzykę i ustawienia. Zmiana w jednym nie rusza pozostałych.</p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((film) => {
              const mine = ready.filter((each) => each.filmId === film.id);
              return <li key={film.id}><Link href={`/film/${film.id}`} className="card block p-4 hover:border-soft"><span className="font-display text-lg font-semibold">{film.name}</span><span className="hint mt-1 block">{film.name === film.title ? '' : `Tytuł: ${film.title}. `}{film.kind === 'short' ? `Short, ${film.lengthS} s` : `${CONCEPT_LABEL[film.concept as ConceptId]?.name ?? film.concept}, ${film.lengthS / 60} min`}, {film.format}{film.tripIds ? `, ${choices.filter((trip) => film.tripIds!.includes(trip.id)).length} z ${counted(choices.length, 'wyjazdu', 'wyjazdów', 'wyjazdów')}` : ''}</span><span className="mt-2 block text-sm">{mine.some((each) => each.state === 'done') ? `${counted(mine.filter((each) => each.state === 'done').length, 'gotowy plik', 'gotowe pliki', 'gotowych plików')}` : mine.some((each) => ['queued', 'running'].includes(each.state)) ? 'Renderuje się' : 'Szkic'}</span></Link></li>;
            })}
          </ul>
        </section>
      ) : null}
      {!chosen ? <section><h1>Nowy film</h1><p className="mt-3">Film powstaje z potwierdzonych wyjazdów. <Link href={`/rok/${project.id}`} className="font-medium underline">Potwierdź choć jeden</Link> i wróć tutaj.</p></section> : (
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <section>
            <div className="mb-4 flex flex-wrap items-center gap-3"><h2 className="text-2xl">Jak opowiedzieć {project.year}?</h2><Act className="btn ml-auto" run={runJob.bind(null, project.id, 'concepts')}>{hasGemini() ? 'Poproś AI o propozycje' : 'Dobierz od nowa'}</Act></div>
            <ul className="mb-6 space-y-3">
              {picks.map((pick) => (
                <li key={pick.id}>
                  <Link href={`?pomysl=${pick.id}`} scroll={false} aria-current={pick.id === chosen.id ? 'true' : undefined} className={`card block p-4 ${pick.id === chosen.id ? 'border-clay ring-1 ring-clay' : 'hover:border-soft'}`}>
                    <span className="flex flex-wrap items-baseline gap-x-3"><span className="font-display text-lg font-semibold">{pick.title}</span><span className="text-sm text-soft">{CONCEPT_LABEL[pick.id].name}: {CONCEPT_LABEL[pick.id].about}</span></span>
                    <span className="mt-1 block text-sm">{pick.why}</span>
                    {pick.highlights.length > 0 ? <span className="hint mt-1 block">Więcej czasu dostaną: {pick.highlights.flatMap((id) => names.get(id) ?? []).join(', ')}.</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="card p-5">
              <ActionForm key={chosen.id} action={createFilm.bind(null, project.id)} submit="Ułóż film"><ScenarioName /><FilmOptions voices={VOICES} trips={choices} value={{ tripIds: null, title: chosen.title, concept: chosen.id, lengthS: 180, format: '16:9', tone: 'cieply', voice: DEFAULT_VOICE, theme: 'atlas', subtitles: true }} /></ActionForm>
            </div>
          </section>
          <section className="card p-5">
            <h2>Short w rytm muzyki</h2>
            <p className="hint mt-1 mb-4">Szybkie cięcia w takt muzyki, bez lektora. Podkład dobierze się sam, a potem możesz dodać własny.</p>
            <ActionForm action={createShort.bind(null, project.id)} submit="Zrób short">
              <ScenarioName />
              <TripPicker trips={choices} value={null} />
              <Field label="Długość"><select className="field" name="lengthS" defaultValue={30}>{SHORT_LENGTHS.map((length) => <option key={length} value={length}>{length} sekund</option>)}</select></Field>
              <Field label="Kształt"><select className="field" name="format"><option value="9:16">Pionowy 9:16</option><option value="16:9">Poziomy 16:9</option></select></Field>
              <Field label="Kolory i mapa"><select className="field" name="theme" defaultValue="atlas">{THEMES.map((theme) => <option key={theme} value={theme}>{THEME_LABEL[theme]}</option>)}</select></Field>
            </ActionForm>
          </section>
        </div>
      )}
    </div>
  );
}
