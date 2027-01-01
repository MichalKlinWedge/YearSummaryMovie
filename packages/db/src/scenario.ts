import { and, eq, inArray, ne } from 'drizzle-orm';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

import type { Db } from './client.ts';
import { type FilmRow, loadStory, NotFound } from './load.ts';
import { dataFile } from './paths.ts';
import { enqueue } from './queue.ts';
import { films, jobs, narrations, newId, scenes } from './schema.ts';

/** Scenariusz to jeden wiersz `films` ze scenami, nagraniami i muzyką. Nazwa rozróżnia je na liście i jest na planszy tytułowej filmu. */

/** Wolna nazwa w roku: zajęta dostaje kolejny numer. */
export async function freeFilmName(db: Db, projectId: string, wanted: string, exceptId?: string): Promise<string> {
  const rows = await db.select({ name: films.name }).from(films).where(and(eq(films.projectId, projectId), ...(exceptId ? [ne(films.id, exceptId)] : [])));
  const taken = new Set(rows.map((row) => row.name.toLocaleLowerCase('pl')));
  let name = wanted;
  for (let n = 2; taken.has(name.toLocaleLowerCase('pl')); n += 1) name = `${wanted.slice(0, 150)} (${n})`;
  return name;
}

const copied = (from: string, to: string) => copyFile(dataFile(from), dataFile(to)).then(() => true, (error: NodeJS.ErrnoException) => {
  if (error.code === 'ENOENT') return false;
  throw error;
});

/**
 * Nowy scenariusz z tymi samymi scenami, tekstami, nagraniami i muzyką oraz zmienionymi ustawieniami; stary zostaje bez zmian.
 * Pliki są kopiowane, bo usunięcie filmu kasuje jego katalogi. Gotowe rendery zostają przy starym.
 */
export async function copyFilm(db: Db, filmId: string, change: Partial<Omit<FilmRow, 'id' | 'projectId' | 'createdAt' | 'updatedAt' | 'music'>> & { name: string }): Promise<string> {
  // Zadania przed scenami: teksty dopisane w międzyczasie są już w scenach, a najwyżej powstaną drugi raz.
  const [film] = await db.select().from(films).where(eq(films.id, filmId));
  if (!film) throw new NotFound();
  const waiting = (await db.select().from(jobs).where(and(eq(jobs.projectId, film.projectId), inArray(jobs.type, ['script', 'beat']), inArray(jobs.state, ['queued', 'running'])))).filter((job) => job.data.filmId === filmId);
  const [story, recorded] = await Promise.all([loadStory(db, filmId), db.select().from(narrations).where(eq(narrations.filmId, filmId))]);
  const id = newId();
  const keys = new Map(story.map((scene) => [scene.key, newId()]));
  const { id: _, createdAt: _created, updatedAt: _updated, ...row } = film;
  try {
    for (const dir of ['narration', 'music']) await mkdir(dataFile(`${dir}/${id}`), { recursive: true });
    const voices: (typeof narrations.$inferInsert)[] = [];
    for (const voice of recorded) {
      const file = `narration/${id}/${path.basename(voice.file)}`;
      if (await copied(voice.file, file)) voices.push({ ...voice, filmId: id, file });
    }
    const music = film.music ? { ...film.music, file: `music/${id}/${path.basename(film.music.file)}` } : null;
    const hasMusic = music !== null && (await copied(film.music!.file, music.file));
    await db.transaction(async (tx) => {
      await tx.insert(films).values({ ...row, ...change, id, music: hasMusic ? music : null });
      if (story.length > 0) await tx.insert(scenes).values(story.map((scene, i) => ({ id: keys.get(scene.key)!, filmId: id, position: i + 1, type: scene.type, tripId: scene.tripId ?? null, params: scene.params, text: scene.text, locked: scene.locked, factIds: scene.factIds })));
      if (voices.length > 0) await tx.insert(narrations).values(voices);
      for (const job of waiting) await enqueue(tx as unknown as Db, film.projectId, job.type, { ...job.data, filmId: id, ...(Array.isArray(job.data.keys) ? { keys: job.data.keys.flatMap((key: string) => keys.get(key) ?? []) } : {}) });
    });
  } catch (error) {
    for (const dir of ['narration', 'music']) await rm(dataFile(`${dir}/${id}`), { recursive: true, force: true });
    throw error;
  }
  return id;
}
