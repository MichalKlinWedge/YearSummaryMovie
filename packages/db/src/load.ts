import { computedFacts, type Fact, type FilmMusic, type FilmProps, type FilmScene, homeOn, type LngLat, MAP_BASE, onlyTrips, type Place, sceneMs, sceneView, beatView, type StoryScene, type ViewType, type YearData, type YearLeg, type YearTrip } from '@film/core';
import { and, asc, eq, inArray, like, notInArray, or, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';

import type { Db } from './client.ts';
import { facts, films, homes, legs, media, mediaAnalysis, narrations, newId, notes, people, projects, scenes, stops, tripPeople, trips, tripStarts } from './schema.ts';

/** Adresy plików: web daje własne API, worker lokalny serwer plików. */
export type Urls = { media: (item: { id: string; dir: string; type: 'photo' | 'video' }) => string; file: (path: string) => string };
export const mediaFile = (item: { dir: string; type: 'photo' | 'video' }) => `${item.dir}/${item.type === 'video' ? 'film.mp4' : 'film.jpg'}`;

export class NotFound extends Error {}

export async function loadYear(db: Db, projectId: string, urls: Urls, states: readonly ('confirmed' | 'proposed')[] = ['confirmed']): Promise<YearData> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) throw new NotFound();
  const [homeRows, tripRows] = await Promise.all([
    db.select().from(homes).where(eq(homes.userId, project.userId)),
    db.select().from(trips).where(and(eq(trips.projectId, projectId), inArray(trips.state, [...states]))).orderBy(asc(trips.start)),
  ]);
  const ids = tripRows.map((trip) => trip.id);
  const none = ids.length === 0;
  const [stopRows, legRows, peopleRows, noteRows, mediaRows, startRows] = none ? [[], [], [], [], [], []] as never : await Promise.all([
    db.select().from(stops).where(inArray(stops.tripId, ids)).orderBy(asc(stops.position)),
    db.select().from(legs).where(inArray(legs.tripId, ids)).orderBy(asc(legs.position)),
    db.select({ tripId: tripPeople.tripId, name: people.name, startId: tripPeople.startId }).from(tripPeople).innerJoin(people, eq(people.id, tripPeople.personId)).where(and(inArray(tripPeople.tripId, ids), eq(people.consent, true))).orderBy(asc(people.name)),
    db.select().from(notes).where(inArray(notes.tripId, ids)).orderBy(asc(notes.date), asc(notes.createdAt)),
    db.select({ item: media, description: mediaAnalysis.description }).from(media).leftJoin(mediaAnalysis, eq(mediaAnalysis.mediaId, media.id)).where(and(inArray(media.tripId, ids), eq(media.state, 'ready'), eq(media.hidden, false))).orderBy(asc(media.takenAt)),
    db.select().from(tripStarts).where(inArray(tripStarts.tripId, ids)).orderBy(asc(tripStarts.id)),
  ]);

  const periods = homeRows.map((home) => ({ name: home.name, lat: home.shownLat, lng: home.shownLng, from: home.from, to: home.to, country: home.country }));
  const homeAt = (date: string): Place => {
    const home = homeOn(periods, date) as (typeof periods)[number] | null;
    return home ? { name: home.name, lat: home.lat, lng: home.lng, ...(home.country ? { country: home.country } : {}) } : { name: 'Dom', lat: 52.07, lng: 19.48, country: 'PL' };
  };

  const list = tripRows.map((trip): YearTrip => {
    const home = homeAt(trip.start);
    const places = stopRows.filter((stop) => stop.tripId === trip.id).map((stop) => ({ id: stop.id, name: stop.name, lat: stop.lat, lng: stop.lng, ...(stop.country ? { country: stop.country } : {}) }));
    const mineLegs = legRows.filter((leg) => leg.tripId === trip.id);
    const toLeg = (leg: (typeof legRows)[number], origin: Place): YearLeg => {
      const place = (id: string | null): Place => places.find((each) => each.id === id) ?? origin;
      return {
        id: leg.id, mode: leg.mode, km: leg.km, track: leg.track,
        from: leg.track ? (places[0] ?? origin) : place(leg.fromStopId), to: leg.track ? (places[0] ?? origin) : place(leg.toStopId),
        ...(leg.date ? { date: leg.date } : {}), ...(leg.line ? { line: leg.line as LngLat[] } : {}), ...(leg.name ? { name: leg.name } : {}), ...(leg.ascentM ? { ascentM: leg.ascentM } : {}), ...(leg.profile ? { profile: leg.profile } : {}),
      };
    };
    const mine = mediaRows.filter(({ item }) => item.tripId === trip.id);
    return {
      id: trip.id, title: trip.title, start: trip.start, end: trip.end, kind: trip.kind,
      ...(trip.rating === null ? {} : { rating: trip.rating }), ...(trip.weight === null ? {} : { weight: trip.weight }),
      stops: places,
      legs: mineLegs.filter((leg) => leg.startId === null).map((leg) => toLeg(leg, home)),
      starts: startRows.filter((start) => start.tripId === trip.id).map((start) => {
        const origin: Place = { name: start.name, lat: start.lat, lng: start.lng, ...(start.country ? { country: start.country } : {}) };
        return { id: start.id, place: origin, people: peopleRows.filter((person) => person.startId === start.id).map((person) => person.name), legs: mineLegs.filter((leg) => leg.startId === start.id).map((leg) => toLeg(leg, origin)) };
      }),
      people: peopleRows.filter((person) => person.tripId === trip.id).map((person) => person.name),
      notes: noteRows.filter((note) => note.tripId === trip.id).map((note) => ({ id: note.id, text: note.question ? `${note.question} ${note.text}` : note.text, ...(note.date ? { date: note.date } : {}) })),
      photos: mine.filter(({ item }) => item.type === 'photo').map(({ item, description }) => ({ id: item.id, url: urls.media(item), width: item.width ?? 1600, height: item.height ?? 1200, local: item.takenLocal ?? `${trip.start}T12:00:00`, score: item.score + (item.favorite ? 1 : 0), ...(item.caption ? { caption: item.caption } : {}), ...(description ? { description } : {}) })),
      clips: mine.filter(({ item }) => item.type === 'video').map(({ item }) => ({ id: item.id, url: urls.media(item), seconds: item.seconds ?? 5, local: item.takenLocal ?? `${trip.start}T12:00:00`, ...(item.caption ? { caption: item.caption } : {}) })),
    };
  });
  return { year: project.year, title: project.title, home: homeAt(`${project.year}-07-01`), trips: list, next: project.settings.next ?? [], knownCountries: project.settings.knownCountries ?? [] };
}

/**
 * Fakty po zmianie danych: policzone od nowa (odrzucone zostają odrzucone), notatki użytkownika jako potwierdzone.
 * Fakty wyliczone, których już nie ma, znikają.
 */
export async function refreshFacts(db: Db, projectId: string, data: YearData): Promise<void> {
  const fresh = [
    ...computedFacts(data),
    ...data.trips.flatMap((trip) => trip.notes.map((note) => ({ key: `notatka:${note.id}`, tripId: trip.id, text: note.text.slice(0, 1000), source: 'user' as const }))),
  ];
  await db.transaction(async (tx) => {
    for (const fact of fresh) {
      const value = 'value' in fact ? (fact.value ?? null) : null;
      const unit = 'unit' in fact ? (fact.unit ?? null) : null;
      await tx.insert(facts).values({ projectId, tripId: fact.tripId ?? null, key: fact.key, text: fact.text, value, unit, source: fact.source, state: 'confirmed' })
        .onDuplicateKeyUpdate({ set: { text: fact.text, value, unit } });
    }
    await tx.delete(facts).where(and(eq(facts.projectId, projectId), inArray(facts.source, ['computed', 'user']), ...(fresh.length > 0 ? [notInArray(facts.key, fresh.map((fact) => fact.key))] : []), sql`${facts.key} not like 'wlasny:%'`));
  });
}

/** Fakt ułożony przez AI pamięta w kluczu notatkę albo postój, z którego powstał. */
export const fromSource = (fact: { key: string }, sourceId: string) => fact.key.startsWith(`ai:${sourceId}:`);
/** Warunek na fakty od AI z tych notatek albo postojów. */
export const aiFactsOf = (projectId: string, sourceIds: readonly string[]) => and(eq(facts.projectId, projectId), eq(facts.source, 'ai'), or(sql`false`, ...sourceIds.map((id) => like(facts.key, `ai:${id}:%`))));

/** Nowe propozycje AI w miejsce starych; fakty już zatwierdzone i odrzucone zostają. */
export async function proposeFacts(db: Db, projectId: string, tripId: string, found: readonly { sourceId: string; text: string }[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(facts).where(and(eq(facts.tripId, tripId), eq(facts.source, 'ai'), eq(facts.state, 'proposed')));
    if (found.length > 0) await tx.insert(facts).values(found.map(({ sourceId, text }) => ({ projectId, tripId, key: `ai:${sourceId}:${newId()}`, text, source: 'ai' as const, state: 'proposed' as const })));
  });
}

export async function loadFacts(db: Db, projectId: string): Promise<Fact[]> {
  const rows = await db.select().from(facts).where(eq(facts.projectId, projectId)).orderBy(asc(facts.key));
  return rows.map((row) => ({ id: row.id, key: row.key, text: row.text, source: row.source, state: row.state, ...(row.tripId ? { tripId: row.tripId } : {}), ...(row.value === null ? {} : { value: row.value }), ...(row.unit ? { unit: row.unit } : {}) }));
}

/** Odcisk nagrania: ten sam tekst i głos = to samo nagranie. */
export const narrationHash = (text: string, voice: string) => createHash('sha1').update(`${voice}\n${text.trim()}`).digest('hex');

export type FilmRow = typeof films.$inferSelect;
export type LoadedFilm = { film: FilmRow; story: StoryScene[]; props: FilmProps; missingVoice: string[]; dropped: string[]; /** Odciski wszystkich nagrań filmu, także innymi głosami. */ recorded: ReadonlySet<string> };
/** Ile scen trzeba by nagrać, gdyby film czytał ten głos. */
export const missingWith = ({ story, dropped, recorded }: Pick<LoadedFilm, 'story' | 'dropped' | 'recorded'>, voice: string) => story.filter((scene) => scene.text.trim() !== '' && !dropped.includes(scene.key) && !recorded.has(narrationHash(scene.text, voice))).length;
/** Migawka filmu w `film_versions.script`. */
export type FilmSnapshot = { film: Pick<FilmRow, 'title' | 'concept' | 'lengthS' | 'format' | 'tone' | 'voice' | 'theme' | 'subtitles' | 'music' | 'kind'> & { /** Brak w migawkach sprzed wyboru wyjazdów. */ tripIds?: string[] | null }; story: StoryScene[] };

export async function loadStory(db: Db, filmId: string): Promise<StoryScene[]> {
  const rows = await db.select().from(scenes).where(eq(scenes.filmId, filmId)).orderBy(asc(scenes.position));
  return rows.map((row): StoryScene => ({ key: row.id, type: row.type as ViewType, ...(row.tripId ? { tripId: row.tripId } : {}), params: row.params, text: row.text, locked: row.locked, factIds: row.factIds }));
}

/** Film gotowy do podglądu albo renderu. Sceny bez danych (`dropped`) wypadają z obrazu, ale zostają w scenariuszu. */
export async function loadFilm(db: Db, filmId: string, urls: Urls, options: { data?: YearData; mapBase?: string; snapshot?: FilmSnapshot } = {}): Promise<LoadedFilm> {
  const [row] = await db.select().from(films).where(eq(films.id, filmId));
  if (!row) throw new NotFound();
  const film = options.snapshot ? { ...row, tripIds: null, ...options.snapshot.film } : row;
  const [story, recorded, all] = await Promise.all([
    options.snapshot?.story ?? loadStory(db, filmId),
    db.select().from(narrations).where(eq(narrations.filmId, filmId)),
    options.data ?? loadYear(db, film.projectId, urls),
  ]);
  // Plansza tytułowa pokazuje nazwę scenariusza, nie tytuł roku.
  const year = { ...onlyTrips(all, film.tripIds), title: film.name };
  const voices = new Map(recorded.map((each) => [each.hash, each]));
  const out: FilmScene[] = [];
  const [missingVoice, dropped]: [string[], string[]] = [[], []];
  for (const scene of story) {
    const view = scene.type === 'beat' ? beatView(year, scene.params) : sceneView(scene, year);
    if (view === null) {
      dropped.push(scene.key);
      continue;
    }
    const voice = scene.text.trim() === '' ? undefined : voices.get(narrationHash(scene.text, film.voice));
    if (scene.text.trim() !== '' && !voice) missingVoice.push(scene.key);
    out.push({ key: scene.key, view, text: scene.text, ms: sceneMs(view, scene.text, voice?.ms), ...(voice ? { audio: { url: urls.file(voice.file), ms: voice.ms } } : {}) });
  }
  const music: FilmMusic | undefined = film.music ? { url: urls.file(film.music.file), volume: film.music.volume, skipS: film.music.skipS } : undefined;
  return { film, story, missingVoice, dropped, recorded: new Set(voices.keys()), props: { scenes: out, theme: film.theme, format: film.format, subtitles: film.subtitles, mapBase: options.mapBase ?? MAP_BASE, ...(music ? { music } : {}) } };
}
