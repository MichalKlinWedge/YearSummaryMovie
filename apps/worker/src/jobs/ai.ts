import { composeFacts, describePhotos, PHOTO_BATCH, proposeConcepts, speak, writeCaptions, writeScript } from '@film/ai';
import { conceptPicks, factsOf, onlyTrips, plainNarration, sceneMs, sceneView, type Tone } from '@film/core';
import { dataFile, facts, FatalError, films, loadFacts, loadStory, loadYear, media, mediaAnalysis, narrationHash, narrations, projects, proposeFacts, scenes } from '@film/db';
import { and, desc, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import { mkdir, writeFile } from 'node:fs/promises';

import type { Context } from '../context.ts';
import { open } from '../image.ts';

const NO_KEY = 'Brak klucza GEMINI_API_KEY w pliku .env.';

/** Ocena zdjęć przez AI: tylko za zgodą zapisaną w projekcie, miniatury bez metadanych. */
export async function photosAiJob(context: Context): Promise<void> {
  const { db, job, progress } = context;
  const ai = context.ai('zdjęcia');
  if (!ai) throw new FatalError(NO_KEY);
  const [project] = await db.select().from(projects).where(eq(projects.id, job.projectId));
  if (!project?.settings.aiPhotos) throw new FatalError('Ocena zdjęć przez AI jest wyłączona w ustawieniach roku.');
  const waiting = await db.select({ item: media }).from(media).leftJoin(mediaAnalysis, eq(mediaAnalysis.mediaId, media.id))
    .where(and(eq(media.projectId, project.id), eq(media.type, 'photo'), eq(media.state, 'ready'), eq(media.hidden, false), isNotNull(media.tripId), isNull(mediaAnalysis.mediaId))).orderBy(desc(media.score));
  let model = '';
  ai.onUsage = ((save) => async (usage) => { model = usage.model; await save?.(usage); })(ai.onUsage);
  for (let at = 0; at < waiting.length; at += PHOTO_BATCH) {
    await progress(at / waiting.length, `Ocena zdjęć: ${at} z ${waiting.length}`);
    const batch = waiting.slice(at, at + PHOTO_BATCH).map((row) => row.item);
    const pictures = await Promise.all(batch.map(async (item) => ({ mimeType: 'image/jpeg', data: (await open(dataFile(`${item.dir}/film.jpg`)).resize(768, 768, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer()).toString('base64') })));
    const answers = await describePhotos(ai, pictures);
    for (const [i, item] of batch.entries()) {
      const { description, quality, useful } = answers[i]!;
      await db.insert(mediaAnalysis).values({ mediaId: item.id, description, quality, model }).onDuplicateKeyUpdate({ set: { description, quality, model } });
      await db.update(media).set({ score: useful ? 0.25 * item.score + 0.75 * quality : 0.02 }).where(eq(media.id, item.id));
    }
  }
}

export async function conceptsJob(context: Context): Promise<void> {
  const { db, job, urls } = context;
  const data = await loadYear(db, job.projectId, urls);
  if (data.trips.length === 0) throw new FatalError('Najpierw potwierdź przynajmniej jeden wyjazd.');
  const ai = context.ai('koncepcje');
  const picks = ai ? await proposeConcepts(ai, data) : conceptPicks(data);
  await db.update(projects).set({ concepts: { picks, ai: ai !== null } }).where(eq(projects.id, job.projectId));
}

/** Propozycje faktów kilku wyjazdów z ich notatek i miejsc, jednym zapytaniem. Do lektora trafią dopiero po zatwierdzeniu. */
export async function factsJob(context: Context): Promise<void> {
  const { db, job, urls, progress } = context;
  const { tripIds } = job.data as { tripIds: string[] };
  const ai = context.ai('fakty');
  if (!ai) throw new FatalError(NO_KEY);
  const { trips } = onlyTrips(await loadYear(db, job.projectId, urls), tripIds);
  if (trips.length === 0) return;
  const titles = trips.map((trip) => trip.title).join(', ');
  await progress(0.2, titles);
  // Zatwierdzonych nie powtarzamy, a odrzuconych nie proponujemy drugi raz.
  const settled = await db.select({ tripId: facts.tripId, text: facts.text }).from(facts).where(and(inArray(facts.tripId, trips.map((trip) => trip.id)), eq(facts.source, 'ai'), ne(facts.state, 'proposed')));
  const found = Map.groupBy(await composeFacts(ai, trips.map((trip) => ({ ...trip, known: settled.filter((fact) => fact.tripId === trip.id).map((fact) => fact.text) }))), (fact) => fact.tripId);
  if (found.size === 0) throw new FatalError(`${titles}: AI nie ma nowych faktów. Dopisz coś w notatkach.`);
  // Wyjazd bez nowych propozycji zachowuje poprzednie.
  for (const [tripId, list] of found) await proposeFacts(db, job.projectId, tripId, list);
}

/** Teksty scen: wszystkich niezatwierdzonych albo wskazanych (`keys`). Bez klucza proste zdania z faktów. */
export async function scriptJob(context: Context): Promise<void> {
  const { db, job, urls, progress } = context;
  const { filmId, keys } = job.data as { filmId: string; keys?: string[] };
  const [film] = await db.select().from(films).where(eq(films.id, filmId));
  if (!film) return;
  const data = { ...onlyTrips(await loadYear(db, film.projectId, urls), film.tripIds), title: film.name };
  const [known, story] = [factsOf(await loadFacts(db, film.projectId), data), await loadStory(db, filmId)];
  const ai = context.ai('scenariusz');
  await progress(0.2, ai ? 'AI pisze teksty' : 'Teksty z faktów');

  if (film.kind === 'short') {
    const scene = story.find((each) => each.type === 'beat');
    if (scene && ai) {
      const captions = await writeCaptions(ai, data, film.tone as Tone);
      await db.update(scenes).set({ params: { ...scene.params, captions } }).where(eq(scenes.id, scene.key));
    }
    return;
  }
  const live = story.flatMap((scene) => {
    const view = sceneView(scene, data);
    return view ? [{ ...scene, ms: sceneMs(view, ''), locked: scene.locked || (keys !== undefined && !keys.includes(scene.key)) }] : [];
  });
  const texts = ai
    ? await writeScript(ai, { scenes: live, facts: known, data, tone: film.tone as Tone, title: film.title })
    : live.filter((scene) => !scene.locked).map((scene) => ({ key: scene.key, text: plainNarration(scene, data), factIds: [] as string[] }));
  for (const each of texts) await db.update(scenes).set({ text: each.text, factIds: each.factIds }).where(and(eq(scenes.id, each.key), eq(scenes.locked, false)));
}

/** Nagrania brakujących tekstów. Każde zapisuje się od razu, więc po limicie Google praca idzie dalej, nie od nowa. */
export async function voiceJob(context: Context): Promise<void> {
  const { db, job, progress } = context;
  const { filmId } = job.data as { filmId: string };
  const [film] = await db.select().from(films).where(eq(films.id, filmId));
  if (!film) return;
  const ai = context.ai('lektor');
  if (!ai) throw new FatalError(NO_KEY);
  const known = new Set((await db.select({ hash: narrations.hash }).from(narrations).where(eq(narrations.filmId, filmId))).map((row) => row.hash));
  const wanted = new Map((await loadStory(db, filmId)).filter((scene) => scene.text.trim() !== '').map((scene) => [narrationHash(scene.text, film.voice), scene.text.trim()]));
  const missing = [...wanted].filter(([hash]) => !known.has(hash));
  await mkdir(dataFile(`narration/${filmId}`), { recursive: true });
  for (const [i, [hash, text]] of missing.entries()) {
    await progress(i / missing.length, `Nagranie ${i + 1} z ${missing.length}`);
    const { wav, ms, model } = await speak(ai, text, film.voice);
    const file = `narration/${filmId}/${hash}.wav`;
    await writeFile(dataFile(file), wav);
    await db.insert(narrations).values({ filmId, hash, file, ms, model }).onDuplicateKeyUpdate({ set: { file, ms, model } });
  }
}
