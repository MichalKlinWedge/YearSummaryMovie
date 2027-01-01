import { sample } from '@film/core/fixture';
import { eq } from 'drizzle-orm';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { activity, addMedia, aiFactsOf, claim, connect, copyFilm, dataFile, type Db, enqueue, facts, fail, FatalError, films, finish, freeFilmName, homes, jobs, legs, loadFacts, loadFilm, loadStory, loadYear, media, missingWith, moveLegDates, narrationHash, narrations, newId, notes, openDb, projects, proposeFacts, rebuildLegs, refreshFacts, saveTemp, people, scenes, stops, tripPeople, trips, tripStarts, users } from '../index.ts';

let db: Db;
const [userId, projectId] = [newId(), newId()];
const urls = { media: (item: { id: string }) => `/m/${item.id}`, file: (path: string) => `/f/${path}` };

beforeAll(async () => {
  db = await openDb();
  await db.insert(users).values({ id: userId, email: `test-${userId}@example.test`, passwordHash: 'x' });
  await db.insert(projects).values({ id: projectId, userId, year: 2026, title: 'Test', settings: { knownCountries: ['PL'] } });
  await db.insert(homes).values({ userId, name: 'Wrocław', country: 'PL', lat: 51.1234, lng: 17.0567, shownLat: 51.11, shownLng: 17.03 });
});
afterAll(async () => {
  await db.delete(users).where(eq(users.id, userId));
  await connect().pool.end();
});

describe('dane roku', () => {
  it('składa rok, fakty i film', async () => {
    const source = sample.trips[1]!;
    const [tripId, stopId, filmId] = [newId(), newId(), newId()];
    await db.insert(trips).values([{ id: tripId, projectId, title: 'Maroko', start: source.start, end: source.end, state: 'confirmed', source: 'user' }, { projectId, title: 'Odrzucony', start: '2026-02-01', end: '2026-02-02', state: 'rejected', source: 'exif' }]);
    await db.insert(stops).values({ id: stopId, tripId, position: 0, name: 'Marrakesz', country: 'MA', lat: 31.63, lng: -7.99 });
    await db.insert(legs).values({ tripId, position: 0, fromStopId: null, toStopId: stopId, mode: 'flight', km: 2824, date: source.start });
    await db.insert(media).values({ projectId, tripId, type: 'photo', state: 'ready', name: 'a.jpg', dir: 'media/a', original: 'o.jpg', sha256: 'a', takenAt: new Date('2026-04-29T10:00:00Z'), takenLocal: '2026-04-29T11:00:00', width: 100, height: 80 });
    await db.insert(notes).values({ tripId, text: 'Zgubiliśmy się na sukach.' });

    const year = await loadYear(db, projectId, urls);
    expect(year.trips).toHaveLength(1);
    expect(year.trips[0]!.legs[0]).toMatchObject({ mode: 'flight', from: { name: 'Wrocław', lat: 51.11 }, to: { name: 'Marrakesz' } });
    // Dokładny adres domu nie może wyjść poza wykrywanie wyjazdów.
    expect(JSON.stringify(year)).not.toContain('51.1234');

    await refreshFacts(db, projectId, year);
    const before = await loadFacts(db, projectId);
    expect(before.some((fact) => fact.source === 'user')).toBe(true);
    await refreshFacts(db, projectId, year);
    expect(await loadFacts(db, projectId)).toEqual(before);

    await db.insert(films).values({ id: filmId, projectId, name: 'Zjazd', title: 'F', concept: 'atlas', lengthS: 60, format: '16:9', tone: 'cieply', voice: 'Sulafat', theme: 'atlas' });
    await db.insert(scenes).values([{ filmId, position: 1, type: 'title', params: {}, text: 'Rok 2026.', factIds: [] }, { filmId, position: 2, type: 'travel', tripId, params: { pass: true }, text: '', factIds: [] }, { filmId, position: 3, type: 'track', tripId, params: {}, text: '', factIds: [] }]);
    const film = await loadFilm(db, filmId, urls);
    expect(film.props.scenes.map((scene) => scene.view.type)).toEqual(['title', 'travel']);
    expect(film.props.scenes[0]!.view).toMatchObject({ heading: 'Zjazd' });
    expect(film.missingVoice).toHaveLength(1);
    expect(film.dropped).toHaveLength(1);
    // Nagranie innym głosem nie liczy się dla obecnego, ale wraca po zmianie głosu.
    const recorded = new Set([narrationHash('Rok 2026.', 'Kore')]);
    expect([missingWith(film, 'Sulafat'), missingWith({ ...film, recorded }, 'Sulafat'), missingWith({ ...film, recorded }, 'Kore')]).toEqual([1, 1, 0]);
    expect(film.props.scenes[1]!.view).toMatchObject({ from: { code: 'WRO' }, to: { code: 'RAK' }, pass: true });

    // Film z wybranych wyjazdów: sceny innych wypadają, a migawka sprzed wyboru pokazuje wszystkie.
    const other = newId();
    await db.insert(trips).values({ id: other, projectId, title: 'Praga', start: '2026-06-04', end: '2026-06-06', state: 'confirmed', source: 'user' });
    const sub = async (options = {}) => (await loadFilm(db, filmId, urls, options)).props.scenes.map((scene) => ('sub' in scene.view ? scene.view.sub : scene.view.type));
    expect((await sub())[0]).toMatch(/^2 wyjazdy/);
    await db.update(films).set({ tripIds: [other] }).where(eq(films.id, filmId));
    expect(await sub()).toEqual(['1 wyjazd · 3 dni poza domem']);
    const { tripIds: _, ...old } = film.film;
    expect(await sub({ snapshot: { film: old, story: film.story } })).toHaveLength(2);
  });
});

describe('fakty od AI', () => {
  it('nowe propozycje zastępują stare, a zatwierdzone przeżywają ponowne liczenie', async () => {
    const [id, tripId, noteId] = [newId(), newId(), newId()];
    await db.insert(projects).values({ id, userId, year: 2022, title: 'Fakty', settings: {} });
    await db.insert(trips).values({ id: tripId, projectId: id, title: 'Oslo', start: '2022-05-01', end: '2022-05-03', state: 'confirmed', source: 'user' });
    await db.insert(notes).values({ id: noteId, tripId, text: 'drogo!!' });
    const ai = async () => (await loadFacts(db, id)).filter((fact) => fact.source === 'ai').map((fact) => [fact.text, fact.state]);

    await proposeFacts(db, id, tripId, [{ sourceId: noteId, text: 'Było drogo.' }, { sourceId: newId(), text: 'Oslo leży nad fiordem.' }]);
    await db.update(facts).set({ state: 'confirmed' }).where(aiFactsOf(id, [noteId]));
    await proposeFacts(db, id, tripId, [{ sourceId: newId(), text: 'W Oslo jest opera.' }]);
    await refreshFacts(db, id, await loadYear(db, id, urls));
    expect((await ai()).sort()).toEqual([['Było drogo.', 'confirmed'], ['W Oslo jest opera.', 'proposed']]);

    await db.delete(facts).where(aiFactsOf(id, []));
    expect(await ai()).toHaveLength(2);
    await db.delete(facts).where(aiFactsOf(id, [noteId]));
    expect(await ai()).toEqual([['W Oslo jest opera.', 'proposed']]);
    await db.delete(projects).where(eq(projects.id, id));
  });
});

describe('daty przejazdów', () => {
  it('dojazd i powrót idą za datami wyjazdu, reszta zostaje', async () => {
    const [id, tripId, a, b] = [newId(), newId(), newId(), newId()];
    await db.insert(projects).values({ id, userId, year: 2024, title: 'Daty', settings: {} });
    await db.insert(trips).values({ id: tripId, projectId: id, title: 'Karkonosze', start: '2024-03-17', end: '2024-03-19', state: 'confirmed', source: 'user' });
    await db.insert(stops).values([a, b].map((stop, position) => ({ id: stop, tripId, position, name: stop.slice(-4), lat: 50 + position, lng: 15 })));
    const leg = { tripId, mode: 'car' as const, km: 100 };
    await db.insert(legs).values([{ ...leg, position: 0, toStopId: a, date: '2024-03-17' }, { ...leg, position: 1, fromStopId: a, toStopId: b, date: '2024-03-18' }, { ...leg, position: 2, fromStopId: b, date: '2024-03-19' }, { ...leg, position: 3, track: true, mode: 'walk', date: '2024-03-18' }]);
    const dates = async () => (await db.select({ date: legs.date }).from(legs).where(eq(legs.tripId, tripId)).orderBy(legs.position)).map((each) => each.date);

    await moveLegDates(db, tripId, { start: '2024-03-17', end: '2024-03-19' }, { start: '2024-04-17', end: '2024-04-19' });
    expect(await dates()).toEqual(['2024-04-17', '2024-03-18', '2024-04-19', '2024-03-18']);
    // Powrót z własną datą w środku wyjazdu nie zmienia się przy wydłużeniu.
    await db.update(legs).set({ date: '2024-04-18' }).where(eq(legs.fromStopId, b));
    await moveLegDates(db, tripId, { start: '2024-04-17', end: '2024-04-19' }, { start: '2024-04-16', end: '2024-04-20' });
    expect(await dates()).toEqual(['2024-04-16', '2024-03-18', '2024-04-18', '2024-03-18']);
    await db.delete(projects).where(eq(projects.id, id));
  });
});

describe('przejazdy po zmianie miejsca', () => {
  it('nowy postój dostaje wybrany transport, przeniesiony zachowuje go z nowymi kilometrami', async () => {
    const [id, tripId, a, b] = [newId(), newId(), newId(), newId()];
    await db.insert(projects).values({ id, userId, year: 2023, title: 'Miejsca', settings: {} });
    await db.insert(trips).values({ id: tripId, projectId: id, title: 'Biegówki', start: '2023-01-02', end: '2023-01-04', state: 'confirmed', source: 'user' });
    const rides = async () => (await db.select({ from: legs.fromStopId, to: legs.toStopId, mode: legs.mode, km: legs.km }).from(legs).where(eq(legs.tripId, tripId)).orderBy(legs.position));

    await db.insert(stops).values({ id: a, tripId, position: 0, name: 'Międzygórze', country: 'PL', lat: 50.23, lng: 16.77 });
    await rebuildLegs(db, tripId, { stopId: a, mode: 'train' });
    const near = await rides();
    expect(near.map(({ from, to, mode }) => [from, to, mode])).toEqual([[null, a, 'train'], [a, null, 'train']]);

    // Kilometry wpisane z ręki dotyczyły starego miejsca.
    await db.update(legs).set({ km: 999 }).where(eq(legs.toStopId, a));
    await rebuildLegs(db, tripId);
    expect((await rides())[0]!.km).toBe(999);
    await db.update(stops).set({ name: 'Zakopane', lat: 49.3, lng: 19.95 }).where(eq(stops.id, a));
    await rebuildLegs(db, tripId, { stopId: a });
    const far = await rides();
    expect(far.map((leg) => leg.mode)).toEqual(['train', 'train']);
    expect(far[0]!.km).toBe(far[1]!.km);
    expect(far[0]!.km).toBeGreaterThan(near[0]!.km);
    expect(far[0]!.km).toBeLessThan(999);

    // Kolejny postój nie rusza dojazdu do pierwszego.
    await db.insert(stops).values({ id: b, tripId, position: 1, name: 'Kraków', country: 'PL', lat: 50.06, lng: 19.94 });
    await rebuildLegs(db, tripId, { stopId: b, mode: 'bus' });
    expect((await rides()).map((leg) => leg.mode)).toEqual(['train', 'bus', 'bus']);
    await db.delete(projects).where(eq(projects.id, id));
  });
});

describe('inne miejsca startu', () => {
  it('mają własny dojazd i powrót, a trasa z domu się nie zmienia', async () => {
    const [id, tripId, a, b, startId, ala, olek] = [newId(), newId(), newId(), newId(), newId(), newId(), newId()];
    await db.insert(projects).values({ id, userId, year: 2021, title: 'Starty', settings: {} });
    await db.insert(trips).values({ id: tripId, projectId: id, title: 'Tatry', start: '2021-07-02', end: '2021-07-05', state: 'confirmed', source: 'user' });
    await db.insert(stops).values({ id: a, tripId, position: 0, name: 'Zakopane', country: 'PL', lat: 49.3, lng: 19.95 });
    await db.insert(people).values([{ id: ala, userId, name: 'Ala' }, { id: olek, userId, name: 'Olek' }]);
    await rebuildLegs(db, tripId);
    const rides = async () => db.select({ start: legs.startId, from: legs.fromStopId, to: legs.toStopId, mode: legs.mode, km: legs.km, date: legs.date }).from(legs).where(eq(legs.tripId, tripId)).orderBy(legs.position);
    const before = await rides();

    await db.insert(tripStarts).values({ id: startId, tripId, name: 'Kraków', country: 'PL', lat: 50.06, lng: 19.94 });
    await db.insert(tripPeople).values([{ tripId, personId: ala }, { tripId, personId: olek, startId }]);
    await rebuildLegs(db, tripId, { startId, mode: 'bus' });
    const after = await rides();
    expect(after.slice(0, 2)).toEqual(before);
    expect(after.slice(2).map(({ km: _, ...leg }) => leg)).toEqual([{ start: startId, from: null, to: a, mode: 'bus', date: '2021-07-02' }, { start: startId, from: a, to: null, mode: 'bus', date: '2021-07-05' }]);

    // Własne kilometry zostają, a po dołożeniu postoju powrót rusza z niego tym samym środkiem transportu.
    await db.update(legs).set({ km: 101 }).where(eq(legs.id, (await db.select().from(legs).where(eq(legs.startId, startId)).orderBy(legs.position))[0]!.id));
    await db.insert(stops).values({ id: b, tripId, position: 1, name: 'Krynica', country: 'PL', lat: 49.42, lng: 20.96 });
    await rebuildLegs(db, tripId, { stopId: b, mode: 'train' });
    expect((await rides()).map(({ start, from, to, mode }) => [start, from, to, mode])).toEqual([[null, null, a, 'car'], [null, a, b, 'train'], [null, b, null, 'train'], [startId, null, a, 'bus'], [startId, b, null, 'bus']]);
    expect((await rides())[3]!.km).toBe(101);

    const year = await loadYear(db, id, urls);
    expect(year.trips[0]!.legs).toHaveLength(3);
    expect(year.trips[0]!.starts).toMatchObject([{ place: { name: 'Kraków' }, people: ['Olek'], legs: [{ from: { name: 'Kraków' }, to: { name: 'Zakopane' } }, { from: { name: 'Krynica' }, to: { name: 'Kraków' } }] }]);

    // Usunięcie miejsca zabiera jego przejazdy, a osoba zostaje i znów jedzie z domu.
    await db.delete(tripStarts).where(eq(tripStarts.id, startId));
    expect(await rides()).toHaveLength(3);
    expect((await db.select().from(tripPeople).where(eq(tripPeople.tripId, tripId))).map((each) => each.startId)).toEqual([null, null]);
    await db.delete(projects).where(eq(projects.id, id));
  });
});

describe('wgrywanie', () => {
  it('ten sam plik nie dubluje się, a wskazany wyjazd go przejmuje', async () => {
    const [dir, before] = [await mkdtemp(path.join(tmpdir(), 'film-media-')), process.env.DATA_DIR];
    process.env.DATA_DIR = dir;
    const [id, first, second] = [newId(), newId(), newId()];
    try {
      await db.insert(projects).values({ id, userId, year: 2025, title: 'Wgrywanie', settings: {} });
      await db.insert(trips).values([first, second].map((trip) => ({ id: trip, projectId: id, title: trip, start: '2025-04-17', end: '2025-04-19', state: 'confirmed' as const, source: 'user' as const })));
      const add = async (extra: Parameters<typeof addMedia>[4]) => addMedia(db, id, await saveTemp(new Uint8Array([1, 2, 3])), 'a.jpg', extra);
      const at = async () => (await db.select({ id: media.id, tripId: media.tripId }).from(media).where(eq(media.projectId, id)));

      const added = await add({ tripId: first, move: true });
      expect(added.was).toBe('new');
      // Import i ZIP nie cofają ręcznego przypisania.
      expect((await add({ tripId: second })).was).toBe('known');
      expect((await add({})).was).toBe('known');
      expect((await add({ tripId: first, move: true })).was).toBe('known');
      expect(await at()).toEqual([{ id: added.id, tripId: first }]);
      expect(await add({ tripId: second, move: true })).toEqual({ id: added.id, was: 'moved' });
      expect(await at()).toEqual([{ id: added.id, tripId: second }]);
    } finally {
      await db.delete(projects).where(eq(projects.id, id));
      if (before === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = before;
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('scenariusze', () => {
  it('kopia ma własne sceny, nagrania i muzykę, a stary scenariusz się nie zmienia', async () => {
    const [dir, before] = [await mkdtemp(path.join(tmpdir(), 'film-scenariusz-')), process.env.DATA_DIR];
    process.env.DATA_DIR = dir;
    const [id, filmId] = [newId(), newId()];
    try {
      await db.insert(projects).values({ id, userId, year: 2022, title: 'Scenariusze', settings: {} });
      const music = { file: `music/${filmId}/a.flac`, name: 'Podkład', volume: 0.3, skipS: 2, bpm: 90 };
      await db.insert(films).values({ id: filmId, projectId: id, name: 'Rodzinny', title: 'Rok', concept: 'atlas', lengthS: 60, format: '16:9', tone: 'cieply', voice: 'Sulafat', theme: 'atlas', music });
      await db.insert(scenes).values([{ filmId, position: 1, type: 'title', params: { heading: 'Start' }, text: 'Mój tekst.', locked: true, factIds: [] }, { filmId, position: 2, type: 'outro', params: {}, text: '', factIds: [] }]);
      const hash = narrationHash('Mój tekst.', 'Sulafat');
      const voice = `narration/${filmId}/${hash}.wav`;
      for (const [file, body] of [[voice, 'głos'], [music.file, 'muzyka']] as const) {
        await mkdir(path.dirname(dataFile(file)), { recursive: true });
        await writeFile(dataFile(file), body);
      }
      // Drugie nagranie bez pliku na dysku nie przechodzi do kopii.
      await db.insert(narrations).values([{ filmId, hash, file: voice, ms: 1500, model: 'm' }, { filmId, hash: 'f'.repeat(40), file: `narration/${filmId}/brak.wav`, ms: 1, model: 'm' }]);
      const [first, last] = await loadStory(db, filmId);
      await enqueue(db, id, 'script', { filmId, keys: [last!.key] });
      const old = await loadFilm(db, filmId, urls);

      const copyId = await copyFilm(db, filmId, { name: 'Lotniczy', title: 'Loty', format: '9:16' });
      const copy = await loadFilm(db, copyId, urls);
      expect(copy.film).toMatchObject({ name: 'Lotniczy', title: 'Loty', format: '9:16', tone: 'cieply', music: { ...music, file: `music/${copyId}/a.flac` } });
      expect(copy.story.map(({ key: _, ...scene }) => scene)).toEqual(old.story.map(({ key: _, ...scene }) => scene));
      expect(copy.props.scenes[0]!.audio?.ms).toBe(1500);
      expect(copy.missingVoice).toEqual([]);
      expect(await db.select().from(narrations).where(eq(narrations.filmId, copyId))).toHaveLength(1);
      expect((await db.select().from(jobs).where(eq(jobs.projectId, id))).map((job) => job.data)).toContainEqual({ filmId: copyId, keys: [copy.story[1]!.key] });

      await db.update(scenes).set({ text: 'Inny.' }).where(eq(scenes.id, copy.story[0]!.key));
      expect((await loadStory(db, filmId))[0]).toEqual(first);
      expect((await loadFilm(db, filmId, urls)).film).toEqual(old.film);
      // Usunięcie starego nie zabiera kopii plików.
      await db.delete(films).where(eq(films.id, filmId));
      for (const kind of ['narration', 'music']) await rm(dataFile(`${kind}/${filmId}`), { recursive: true, force: true });
      expect(await readFile(dataFile(`narration/${copyId}/${hash}.wav`), 'utf8')).toBe('głos');
      expect(await readFile(dataFile(`music/${copyId}/a.flac`), 'utf8')).toBe('muzyka');

      expect(await freeFilmName(db, id, 'Nowy')).toBe('Nowy');
      expect(await freeFilmName(db, id, 'lotniczy')).toBe('lotniczy (2)');
      expect(await freeFilmName(db, id, 'Lotniczy', copyId)).toBe('Lotniczy');
    } finally {
      await db.delete(projects).where(eq(projects.id, id));
      if (before === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = before;
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('kolejka', () => {
  it('nie daje jednego zadania dwóm workerom', async () => {
    for (let i = 0; i < 6; i += 1) await enqueue(db, projectId, 'beat', { i });
    const taken = await Promise.all(Array.from({ length: 6 }, () => claim(db, ['beat'])));
    const ids = taken.flatMap((job) => (job ? [job.id] : []));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) await finish(db, id);
    await db.delete(jobs).where(eq(jobs.projectId, projectId));
  });
  it('nie dubluje czekających, ponawia i kończy błędem', async () => {
    const first = await enqueue(db, projectId, 'detect', { a: 1, b: 2 }, { once: true });
    expect(await enqueue(db, projectId, 'detect', { b: 2, a: 1 }, { once: true })).toBe(first);
    const job = (await claim(db, ['detect']))!;
    expect(await fail(db, job, new Error('chwilowy'))).toBe(false);
    expect(await claim(db, ['detect'])).toBeNull();
    expect(await fail(db, job, new FatalError('koniec'))).toBe(true);
    expect((await activity(db, projectId)).find((each) => each.type === 'detect')).toMatchObject({ state: 'failed', error: 'koniec' });
  });
  it('przejmuje zadanie po padniętym workerze', async () => {
    const id = await enqueue(db, projectId, 'weather');
    await claim(db, ['weather']);
    await db.update(jobs).set({ lockedUntil: new Date(Date.now() - 1000) }).where(eq(jobs.id, id));
    expect((await claim(db, ['weather']))?.attempts).toBe(2);
  });
});
