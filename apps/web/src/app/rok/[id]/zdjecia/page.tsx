import { media, trips } from '@film/db';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import Link from 'next/link';

import { runJob } from '@/actions/year';
import { MediaGrid } from '@/components/media-grid';
import { Act } from '@/components/ui';
import { gridItems, photoAiAsk } from '@/lib/media';
import { ownProject } from '@/lib/server';

const PAGE = 240;

export default async function Photos({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pokaz?: string; strona?: string }> }) {
  const { db, project } = await ownProject((await params).id);
  const { pokaz = 'wszystkie', strona = '1' } = await searchParams;
  const page = Math.max(1, Number.parseInt(strona, 10) || 1);
  const mine = eq(media.projectId, project.id);
  const filters = {
    wszystkie: { label: 'Wszystkie', where: mine }, bez: { label: 'Bez wyjazdu', where: and(mine, isNull(media.tripId), eq(media.hidden, false)) }, ulubione: { label: 'Ulubione', where: and(mine, eq(media.favorite, true)) },
    ukryte: { label: 'Ukryte', where: and(mine, eq(media.hidden, true)) }, bledy: { label: 'Nieudane', where: and(mine, eq(media.state, 'failed')) },
  };
  const active = pokaz in filters ? (pokaz as keyof typeof filters) : 'wszystkie';
  const [{ items, total }, list] = await Promise.all([gridItems(db, filters[active].where, PAGE, (page - 1) * PAGE), db.select({ id: trips.id, title: trips.title }).from(trips).where(and(eq(trips.projectId, project.id), ne(trips.state, 'rejected'))).orderBy(asc(trips.start))]);
  const href = (to: number) => `?pokaz=${active}&strona=${to}`;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-4">Zdjęcia</h1>
        {Object.entries(filters).map(([key, filter]) => <Link key={key} href={`?pokaz=${key}`} aria-current={key === active ? 'page' : undefined} className={`btn btn-plain ${key === active ? 'border-ink bg-ink text-white hover:border-ink' : ''}`}>{filter.label}</Link>)}
        {project.settings.aiPhotos ? <Act className="btn ml-auto" run={runJob.bind(null, project.id, 'photos_ai')} ask={await photoAiAsk(db, project.id)}>Oceń zdjęcia przez AI</Act> : null}
      </div>
      <p className="hint">{active === 'ukryte' ? 'Powtórki z serii i nieostre zdjęcia chowam automatycznie. Otwórz zdjęcie, żeby je przywrócić.' : 'Gwiazdka daje zdjęciu pierwszeństwo w filmie. Kliknij zdjęcie, żeby dodać podpis, ukryć je albo zmienić wyjazd.'} Plików: {total}.</p>
      {items.length > 0 ? <MediaGrid items={items} trips={list} /> : <p>Nic tu nie ma.</p>}
      {total > PAGE ? <nav className="flex items-center gap-3">{page > 1 ? <Link className="btn btn-plain" href={href(page - 1)}>Poprzednie</Link> : null}<span className="text-sm">Strona {page} z {Math.ceil(total / PAGE)}</span>{page * PAGE < total ? <Link className="btn btn-plain" href={href(page + 1)}>Następne</Link> : null}</nav> : null}
    </div>
  );
}
