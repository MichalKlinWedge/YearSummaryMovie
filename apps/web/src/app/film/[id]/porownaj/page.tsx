import { CONCEPT_LABEL, conceptVariants, counted, MAP_BASE, onlyTrips, type Tone } from '@film/core';
import { loadYear } from '@film/db';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { filmFromConcept } from '@/actions/film';
import { VariantPreview } from '@/components/compare';
import { Shell } from '@/components/shell';
import { Act } from '@/components/ui';
import { ownFilm, webUrls } from '@/lib/server';

export const metadata: Metadata = { title: 'Porównanie sposobów opowieści' };

const clock = (ms: number) => `${Math.floor(Math.round(ms / 1000) / 60)}:${String(Math.round(ms / 1000) % 60).padStart(2, '0')}`;

/** Wszystkie sposoby opowieści na wyjazdach i ustawieniach tego filmu. Liczy się to przy wyświetleniu: scenariusz się nie zmienia, a AI nie pracuje. */
export default async function Compare({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sposob?: string }> }) {
  const { db, project, film } = await ownFilm((await params).id);
  if (film.kind === 'short') notFound();
  const { sposob } = await searchParams;
  const urls = webUrls(film.id);
  const data = { ...onlyTrips(await loadYear(db, project.id, urls), film.tripIds), title: film.name };
  const variants = conceptVariants(data, { lengthS: film.lengthS, format: film.format, theme: film.theme, tone: film.tone as Tone }, (concept) => project.concepts?.picks.find((pick) => pick.id === concept)?.highlights ?? []);
  const chosen = variants.find((each) => each.id === sposob) ?? variants.find((each) => each.id === film.concept) ?? variants[0]!;
  const label = CONCEPT_LABEL[chosen.id];
  const music = film.music ? { url: urls.file(film.music.file), volume: film.music.volume, skipS: film.music.skipS } : undefined;
  return (
    <Shell crumbs={[{ href: `/rok/${project.id}`, label: project.title }, { href: `/rok/${project.id}/filmy`, label: 'Filmy' }, { href: `/film/${film.id}`, label: film.name }]}>
      <div className="space-y-6">
        <div>
          <h1>Porównaj sposoby opowieści</h1>
          <p className="hint mt-1">Te same wyjazdy i ustawienia, ułożone na sześć sposobów. Oglądanie niczego nie zmienia w scenariuszu „{film.name}”. Podgląd jest bez lektora, więc gotowy film może być dłuższy.</p>
        </div>
        {data.trips.length === 0 ? <p>W tym filmie nie ma wyjazdów. <Link href={`/film/${film.id}`} className="font-medium underline">Wybierz je w ustawieniach filmu</Link>.</p> : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            <ul className="space-y-3">
              {variants.map((each) => (
                <li key={each.id}>
                  <Link href={`?sposob=${each.id}`} replace scroll={false} aria-current={each.id === chosen.id ? 'true' : undefined} className={`card block p-4 ${each.id === chosen.id ? 'border-clay ring-1 ring-clay' : 'hover:border-soft'}`}>
                    <span className="flex flex-wrap items-center gap-2"><span className="font-display text-lg font-semibold">{CONCEPT_LABEL[each.id].name}</span>{each.id === film.concept ? <span className="pill">obecny</span> : null}<span className="ml-auto text-sm text-soft tabular-nums">{clock(each.ms)}</span></span>
                    <span className="mt-1 block text-sm">{CONCEPT_LABEL[each.id].about}</span>
                    <span className="hint mt-1 block">Wyjazdy: {each.trips} z {data.trips.length}, {counted(each.photos, 'zdjęcie', 'zdjęcia', 'zdjęć')}{each.skipped.length > 0 ? `. Bez: ${each.skipped.slice(0, 3).join(', ')}${each.skipped.length > 3 ? ` i ${each.skipped.length - 3} innych` : ''}.` : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="space-y-6">
              <section className="card flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-60 flex-1"><h2>{label.name}</h2><p className="hint mt-1">Powstanie nowy scenariusz z tym układem, z tymi samymi ustawieniami i muzyką. Obecny zostanie bez zmian. Zatwierdzone teksty przejdą do scen, które się powtórzą, a pozostałe powstaną od nowa.</p></div>
                <Act run={filmFromConcept.bind(null, film.id, chosen.id)}>Użyj tego</Act>
              </section>
              <VariantPreview key={chosen.id} props={{ scenes: chosen.scenes, theme: film.theme, format: film.format, subtitles: false, mapBase: MAP_BASE, ...(music ? { music } : {}) }} parts={chosen.parts.map((part) => ({ ...part, clock: clock(part.ms) }))} />
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
}
