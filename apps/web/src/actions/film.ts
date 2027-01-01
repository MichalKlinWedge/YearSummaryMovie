'use server';

import { DEFAULT_VOICE, VOICES } from '@film/ai';
import { CONCEPT_LABEL, CONCEPTS, type ConceptId, DEFAULT_BPM, type Draft, FILM_LENGTHS, onlyTrips, SCENE_TYPES, SceneParams, SHORT_LENGTHS, storyboard, THEMES, type Tone, TONES, TRIP_SCENES, type ViewType } from '@film/core';
import { copyFilm, type Db, dataFile, enqueue, type FilmRow, films, type FilmSnapshot, filmVersions, freeFilmName, loadStory, loadYear, newId, projects, renders, scenes, shareLinks, trips } from '@film/db';
import { and, eq, inArray, max } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { act, type Result, Said, text } from '@/lib/action';
import { ownFilm, ownProject, ownRender, sha256, webUrls } from '@/lib/server';

const insertScenes = async (db: Db, filmId: string, drafts: readonly Draft[]) => {
  if (drafts.length > 0) await db.insert(scenes).values(drafts.map((draft, i) => ({ filmId, position: i + 1, type: draft.type, tripId: draft.tripId ?? null, params: draft.params, text: '', factIds: [] })));
};

const FilmForm = z.object({
  title: z.string().min(1, 'Podaj tytuł.').max(160), concept: z.enum(CONCEPTS), lengthS: z.coerce.number().refine((value) => (FILM_LENGTHS as readonly number[]).includes(value)), format: z.enum(['16:9', '9:16']), tone: z.enum(TONES),
  voice: z.string().refine((value) => VOICES.some((voice) => voice.name === value)), theme: z.enum(THEMES), subtitles: z.boolean(),
});
/** Wpisana nazwa scenariusza albo `fallback`, zawsze inna niż pozostałe w roku. */
const readName = (db: Db, projectId: string, form: FormData, fallback: string, exceptId?: string) => freeFilmName(db, projectId, z.string().max(160, 'Nazwa scenariusza jest za długa.').parse(text(form, 'name')) || fallback, exceptId);
const readFilm = (form: FormData) => FilmForm.parse({ title: text(form, 'title'), concept: text(form, 'concept'), lengthS: text(form, 'lengthS'), format: text(form, 'format'), tone: text(form, 'tone'), voice: text(form, 'voice') || DEFAULT_VOICE, theme: text(form, 'theme'), subtitles: form.get('subtitles') === 'on' });

/** Wyjazdy zaznaczone w formularzu; `null` = wszystkie, także te potwierdzone później. */
const readTrips = async (db: Db, projectId: string, form: FormData): Promise<string[] | null> => {
  const all = (await db.select({ id: trips.id }).from(trips).where(and(eq(trips.projectId, projectId), eq(trips.state, 'confirmed')))).map((trip) => trip.id);
  if (all.length === 0) throw new Said('Najpierw potwierdź przynajmniej jeden wyjazd.');
  const chosen = new Set(form.getAll('trips').map(String));
  const ids = all.filter((id) => chosen.has(id));
  if (ids.length === 0) throw new Said('Wybierz przynajmniej jeden wyjazd do filmu.');
  return ids.length === all.length ? null : ids;
};

export async function createFilm(projectId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownProject(projectId);
    const film = { ...readFilm(form), tripIds: await readTrips(db, projectId, form) };
    const data = onlyTrips(await loadYear(db, projectId, webUrls()), film.tripIds);
    const highlights = project.concepts?.picks.find((pick) => pick.id === film.concept)?.highlights ?? [];
    const id = newId();
    await db.insert(films).values({ id, projectId, name: await readName(db, projectId, form, film.title), ...film });
    await insertScenes(db, id, storyboard(data, { ...film, highlights }));
    await enqueue(db, projectId, 'script', { filmId: id });
    await enqueue(db, projectId, 'beat', { filmId: id, propose: 'first' });
    redirect(`/film/${id}`);
  });
}

export async function createShort(projectId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownProject(projectId);
    const lengthS = z.coerce.number().refine((value) => (SHORT_LENGTHS as readonly number[]).includes(value)).parse(text(form, 'lengthS'));
    const tripIds = await readTrips(db, projectId, form);
    const id = newId();
    const title = `${project.title} (short)`.slice(0, 160);
    await db.insert(films).values({ id, projectId, tripIds, kind: 'short', name: await readName(db, projectId, form, title), title, concept: 'atlas', lengthS, format: text(form, 'format') === '16:9' ? '16:9' : '9:16', tone: 'zartobliwy', voice: DEFAULT_VOICE, theme: z.enum(THEMES).parse(text(form, 'theme') || 'atlas'), subtitles: false });
    await insertScenes(db, id, [{ type: 'beat', params: { lengthS, bpm: DEFAULT_BPM } }]);
    await enqueue(db, projectId, 'script', { filmId: id });
    await enqueue(db, projectId, 'beat', { filmId: id, propose: 'first' });
    redirect(`/film/${id}`);
  });
}

/** Zmiana ustawień. Nowa koncepcja albo długość nie rusza scen, dopóki użytkownik nie ułoży ich od nowa. Z `copy` w formularzu ustawienia trafiają do nowego scenariusza (`value`), a ten zostaje bez zmian. */
export async function saveFilm(filmId: string, _: Result, form: FormData): Promise<Result> {
  return act(async () => {
    const { db, film } = await ownFilm(filmId);
    const all = { ...readFilm(form), tripIds: await readTrips(db, film.projectId, form) };
    const change = film.kind === 'short' ? { title: all.title, format: all.format, theme: all.theme, tripIds: all.tripIds } : all;
    const copy = form.has('copy');
    const name = await readName(db, film.projectId, form, change.title, copy ? undefined : filmId);
    const value = copy ? await copyFilm(db, filmId, { ...change, name }) : undefined;
    if (!copy) await db.update(films).set({ ...change, name }).where(eq(films.id, filmId));
    const added = film.tripIds !== null && (change.tripIds === null || change.tripIds.some((id) => !film.tripIds!.includes(id)));
    return { done: `Zapisany ${copy ? 'nowy ' : ''}scenariusz „${name}”.${film.kind === 'film' && added ? ' Sceny dodanych wyjazdów pojawią się po „Ułóż sceny od nowa”.' : ''}`, ...(value ? { value } : {}) };
  });
}
export async function removeFilm(filmId: string): Promise<Result> {
  return act(async () => {
    const { db, film } = await ownFilm(filmId);
    await db.delete(films).where(eq(films.id, filmId));
    for (const dir of ['films', 'narration', 'music']) await rm(dataFile(`${dir}/${filmId}`), { recursive: true, force: true });
    redirect(`/rok/${film.projectId}/filmy`);
  });
}

/** Sceny od nowa według koncepcji i długości. Zatwierdzone teksty wracają do takiej samej sceny, jeśli nadal jest. */
const relay = async (db: Db, project: typeof projects.$inferSelect, film: FilmRow) => {
  const data = onlyTrips(await loadYear(db, project.id, webUrls()), film.tripIds);
  const old = (await loadStory(db, film.id)).filter((scene) => scene.locked);
  const highlights = project.concepts?.picks.find((pick) => pick.id === film.concept)?.highlights ?? [];
  await db.transaction(async (tx) => {
    await tx.delete(scenes).where(eq(scenes.filmId, film.id));
    await insertScenes(tx as unknown as Db, film.id, storyboard(data, { concept: film.concept as ConceptId, lengthS: film.lengthS, format: film.format, theme: film.theme, tone: film.tone as Tone, highlights }));
  });
  const fresh = await loadStory(db, film.id);
  for (const scene of old) {
    const at = fresh.findIndex((each) => each.type === scene.type && each.tripId === scene.tripId);
    if (at >= 0) await db.update(scenes).set({ text: scene.text, locked: true, factIds: scene.factIds }).where(eq(scenes.id, fresh.splice(at, 1)[0]!.key));
  }
  // Kopia scenariusza mogła już dostać takie czekające zadanie.
  await enqueue(db, project.id, 'script', { filmId: film.id }, { once: true });
};
export async function relayFilm(filmId: string): Promise<Result> {
  return act(async () => {
    const { db, film, project } = await ownFilm(filmId);
    await relay(db, project, film);
  });
}
/** Sposób wybrany w porównaniu: nowy scenariusz z tymi samymi ustawieniami i muzyką, a obecny zostaje bez zmian. */
export async function filmFromConcept(filmId: string, chosen: ConceptId): Promise<Result> {
  return act(async () => {
    const { db, film, project } = await ownFilm(filmId);
    if (film.kind === 'short') throw new Said('Short nie ma sposobu opowieści.');
    const concept = z.enum(CONCEPTS).parse(chosen);
    // Nazwa z poprzedniego wyboru nie dokleja się do następnej.
    const base = CONCEPTS.reduce((name, id) => name.replace(new RegExp(`: ${CONCEPT_LABEL[id].name}( \\(\\d+\\))?$`), ''), film.name);
    const name = await freeFilmName(db, project.id, `${base.slice(0, 130)}: ${CONCEPT_LABEL[concept].name}`);
    const id = await copyFilm(db, filmId, { concept, name });
    await relay(db, project, { ...film, id, concept });
    redirect(`/film/${id}`);
  });
}

const SceneChange = z.object({ text: z.string().max(3000).optional(), locked: z.boolean().optional(), params: SceneParams.optional() });
/** Własny tekst od razu jest zatwierdzony: AI go nie nadpisze. */
export async function saveScene(filmId: string, sceneId: string, input: z.input<typeof SceneChange>): Promise<Result> {
  return act(async () => {
    const { db } = await ownFilm(filmId);
    const change = SceneChange.parse(input);
    await db.update(scenes).set({ ...(change.text === undefined ? {} : { text: change.text.trim(), locked: true, factIds: [] }), ...(change.locked === undefined ? {} : { locked: change.locked }), ...(change.params ? { params: change.params } : {}) }).where(and(eq(scenes.id, sceneId), eq(scenes.filmId, filmId)));
  });
}
/** Nowa scena po `afterId`, a z `null` na początku filmu. */
export async function addScene(filmId: string, afterId: string | null, type: ViewType, tripId?: string): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownFilm(filmId);
    const kind = z.enum(SCENE_TYPES).parse(type);
    if (TRIP_SCENES.has(kind)) {
      const [trip] = tripId ? await db.select({ id: trips.id }).from(trips).where(and(eq(trips.id, tripId), eq(trips.projectId, project.id))) : [];
      if (!trip) throw new Said('Ta scena potrzebuje wyjazdu.');
    }
    const id = newId();
    const order = (await loadStory(db, filmId)).map((scene) => scene.key);
    const after = afterId === null ? -1 : order.indexOf(afterId);
    // Scena, po której miała stanąć nowa, mogła zniknąć w innej karcie: wtedy na koniec.
    order.splice(afterId !== null && after < 0 ? order.length : after + 1, 0, id);
    await db.insert(scenes).values({ id, filmId, position: 0, type: kind, tripId: TRIP_SCENES.has(kind) ? tripId! : null, params: kind === 'chapter' ? { heading: 'Rozdział' } : {}, text: '', factIds: [] });
    await renumber(db, order);
    return { value: id };
  });
}
const renumber = async (db: Db, order: readonly string[]) => {
  await db.transaction(async (tx) => {
    for (const [i, id] of order.entries()) await tx.update(scenes).set({ position: i + 1 }).where(eq(scenes.id, id));
  });
};
export async function moveScene(filmId: string, sceneId: string, to: number): Promise<Result> {
  return act(async () => {
    const { db } = await ownFilm(filmId);
    const order = (await loadStory(db, filmId)).map((scene) => scene.key);
    const at = order.indexOf(sceneId);
    if (at < 0) return;
    order.splice(at, 1);
    order.splice(Math.max(0, Math.min(to, order.length)), 0, sceneId);
    await renumber(db, order);
  });
}
export async function removeScene(filmId: string, sceneId: string): Promise<Result> {
  return act(async () => {
    const { db } = await ownFilm(filmId);
    await db.delete(scenes).where(and(eq(scenes.id, sceneId), eq(scenes.filmId, filmId)));
  });
}

/** Teksty: wszystkich niezatwierdzonych scen albo jednej (wtedy przestaje być zatwierdzona). */
export async function writeTexts(filmId: string, sceneId?: string): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownFilm(filmId);
    if (sceneId) await db.update(scenes).set({ locked: false }).where(and(eq(scenes.id, sceneId), eq(scenes.filmId, filmId)));
    await enqueue(db, project.id, 'script', { filmId, ...(sceneId ? { keys: [sceneId] } : {}) }, { once: true });
  });
}
export async function makeVoice(filmId: string): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownFilm(filmId);
    await enqueue(db, project.id, 'voice', { filmId }, { once: true });
  });
}
/** Podkład skomponowany przez aplikację zamiast obecnej muzyki. */
export async function proposeMusic(filmId: string): Promise<Result> {
  return act(async () => {
    const { db, project } = await ownFilm(filmId);
    await enqueue(db, project.id, 'beat', { filmId, propose: 'next' }, { once: true });
  });
}
export async function setMusic(filmId: string, change: { volume?: number; skipS?: number; remove?: true }): Promise<Result> {
  return act(async () => {
    const { db, film, project } = await ownFilm(filmId);
    if (!film.music) return;
    if (change.remove) return void (await db.update(films).set({ music: null }).where(eq(films.id, filmId)));
    await db.update(films).set({ music: { ...film.music, ...(change.volume === undefined ? {} : { volume: z.number().min(0).max(1).parse(change.volume) }), ...(change.skipS === undefined ? {} : { skipS: z.number().min(0).max(3600).parse(change.skipS) }) } }).where(eq(films.id, filmId));
    if (change.skipS !== undefined) await enqueue(db, project.id, 'beat', { filmId }, { once: true });
  });
}

export async function startRender(filmId: string, quality: 'draft' | 'full'): Promise<Result> {
  return act(async () => {
    const { db, film, project } = await ownFilm(filmId);
    const live = await db.select({ id: renders.id }).from(renders).where(and(eq(renders.filmId, filmId), eq(renders.quality, quality), inArray(renders.state, ['queued', 'running'])));
    if (live.length > 0) throw new Said('Ten film już się renderuje.');
    const story = await loadStory(db, filmId);
    if (story.length === 0) throw new Said('Film nie ma scen.');
    const { title, concept, lengthS, format, tone, voice, theme, subtitles, music, kind, tripIds } = film;
    const [last] = await db.select({ n: max(filmVersions.number) }).from(filmVersions).where(eq(filmVersions.filmId, filmId));
    const [versionId, renderId] = [newId(), newId()];
    await db.insert(filmVersions).values({ id: versionId, filmId, number: (last?.n ?? 0) + 1, script: { film: { title, concept, lengthS, format, tone, voice, theme, subtitles, music, kind, tripIds }, story } satisfies FilmSnapshot });
    await db.insert(renders).values({ id: renderId, filmId, versionId, quality: z.enum(['draft', 'full']).parse(quality) });
    await enqueue(db, project.id, 'render', { renderId });
  });
}
/** Scenariusz z chwili tamtego renderu wraca do edytora. */
export async function restoreVersion(renderId: string): Promise<Result> {
  return act(async () => {
    const { db, render } = await ownRender(renderId);
    const [version] = await db.select().from(filmVersions).where(eq(filmVersions.id, render.versionId));
    const { film, story } = version!.script as FilmSnapshot;
    const alive = new Set((await db.select({ id: trips.id }).from(trips)).map((trip) => trip.id));
    const usable = story.filter((scene) => !scene.tripId || alive.has(scene.tripId));
    await db.transaction(async (tx) => {
      await tx.update(films).set({ tripIds: null, ...film }).where(eq(films.id, render.filmId));
      await tx.delete(scenes).where(eq(scenes.filmId, render.filmId));
      if (usable.length > 0) await tx.insert(scenes).values(usable.map((scene, i) => ({ id: scene.key, filmId: render.filmId, position: i + 1, type: scene.type, tripId: scene.tripId ?? null, params: scene.params, text: scene.text, locked: scene.locked, factIds: scene.factIds })));
    });
    return { done: `Przywrócona wersja ${version!.number}.` };
  });
}
export async function removeRender(renderId: string): Promise<Result> {
  return act(async () => {
    const { db, render } = await ownRender(renderId);
    if (render.state === 'running') throw new Said('Poczekaj na koniec renderu.');
    await db.delete(renders).where(eq(renders.id, renderId));
    if (render.file) await rm(dataFile(render.file), { force: true });
  });
}

/** Link publiczny z datą końca. W bazie jest tylko odcisk, więc pełny adres widać raz. */
export async function shareRender(renderId: string, days: number): Promise<Result> {
  return act(async () => {
    const { db, render } = await ownRender(renderId);
    if (render.state !== 'done') throw new Said('Ten film nie jest jeszcze gotowy.');
    const token = randomBytes(24).toString('base64url');
    await db.insert(shareLinks).values({ renderId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + z.number().int().min(1).max(365).parse(days) * 86_400_000) });
    return { value: `/s/${token}` };
  });
}
export async function unshareRender(renderId: string): Promise<Result> {
  return act(async () => {
    const { db } = await ownRender(renderId);
    await db.delete(shareLinks).where(eq(shareLinks.renderId, renderId));
  });
}
