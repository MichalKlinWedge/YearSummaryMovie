import { counted } from '@film/core';
import { films, homes, media, projects, renders, trips } from '@film/db';
import { and, countDistinct, desc, eq } from 'drizzle-orm';
import Link from 'next/link';

import { addYear } from '@/actions/account';
import { Shell } from '@/components/shell';
import { ActionForm, Field } from '@/components/ui';
import { requireUser } from '@/lib/server';

export default async function Years() {
  const { db, user } = await requireUser();
  const [rows, home] = await Promise.all([
    db.select({ id: projects.id, year: projects.year, title: projects.title, trips: countDistinct(trips.id), films: countDistinct(renders.id) }).from(projects).leftJoin(trips, and(eq(trips.projectId, projects.id), eq(trips.state, 'confirmed'))).leftJoin(films, eq(films.projectId, projects.id)).leftJoin(renders, and(eq(renders.filmId, films.id), eq(renders.state, 'done'))).where(eq(projects.userId, user.id)).groupBy(projects.id).orderBy(desc(projects.year)),
    db.select({ id: homes.id }).from(homes).where(eq(homes.userId, user.id)).limit(1),
  ]);
  const covers = new Map(await Promise.all(rows.map(async (row) => {
    const [best] = await db.select({ id: media.id }).from(media).where(and(eq(media.projectId, row.id), eq(media.type, 'photo'), eq(media.state, 'ready'), eq(media.hidden, false))).orderBy(desc(media.favorite), desc(media.score)).limit(1);
    return [row.id, best?.id] as const;
  })));
  const now = new Date();
  // W styczniu podsumowuje się zwykle rok, który właśnie minął.
  const suggested = now.getMonth() < 6 ? now.getFullYear() - 1 : now.getFullYear();
  return (
    <Shell>
      <h1>Twoje lata</h1>
      {home.length === 0 ? <p className="card mt-6 border-clay p-4">Najpierw <Link href="/ustawienia" className="font-medium text-clay-deep underline">zapisz, gdzie jest dom</Link>. Od niego liczą się wyjazdy i trasy na mapie.</p> : null}
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row) => (
          <Link key={row.id} href={`/rok/${row.id}`} className="card group overflow-hidden hover:border-soft">
            <div className="relative aspect-video bg-sand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {covers.get(row.id) ? <img src={`/api/media/${covers.get(row.id)}/thumb.jpg`} alt="" className="h-full w-full object-cover" /> : null}
              <span className="absolute bottom-3 left-4 font-display text-5xl font-semibold text-white drop-shadow-[0_2px_8px_rgba(0,0,0,.55)]">{row.year}</span>
            </div>
            <div className="p-4"><p className="font-medium group-hover:underline">{row.title}</p><p className="hint mt-1">{counted(row.trips, 'wyjazd', 'wyjazdy', 'wyjazdów')}{row.films > 0 ? `, ${counted(row.films, 'gotowy film', 'gotowe filmy', 'gotowych filmów')}` : ''}</p></div>
          </Link>
        ))}
        <section className="card p-5">
          <h2 className="mb-4">Nowy rok</h2>
          <ActionForm action={addYear} submit="Utwórz">
            <Field label="Rok"><input className="field" name="year" type="number" min={1950} max={2100} defaultValue={suggested} required /></Field>
            <Field label="Tytuł" hint="Możesz go zmienić później."><input className="field" name="title" placeholder={`Nasz rok ${suggested}`} maxLength={160} /></Field>
          </ActionForm>
        </section>
      </div>
    </Shell>
  );
}
