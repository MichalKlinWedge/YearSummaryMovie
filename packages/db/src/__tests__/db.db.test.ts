import { sample } from '@film/core/fixture';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { activity, claim, connect, type Db, enqueue, fail, FatalError, films, finish, homes, jobs, legs, loadFacts, loadFilm, loadYear, media, newId, notes, openDb, projects, refreshFacts, scenes, stops, trips, users } from '../index.ts';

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

    await db.insert(films).values({ id: filmId, projectId, title: 'F', concept: 'atlas', lengthS: 60, format: '16:9', tone: 'cieply', voice: 'Sulafat', theme: 'atlas' });
    await db.insert(scenes).values([{ filmId, position: 1, type: 'title', params: {}, text: 'Rok 2026.', factIds: [] }, { filmId, position: 2, type: 'travel', tripId, params: { pass: true }, text: '', factIds: [] }, { filmId, position: 3, type: 'track', tripId, params: {}, text: '', factIds: [] }]);
    const film = await loadFilm(db, filmId, urls);
    expect(film.props.scenes.map((scene) => scene.view.type)).toEqual(['title', 'travel']);
    expect(film.missingVoice).toHaveLength(1);
    expect(film.dropped).toHaveLength(1);
    expect(film.props.scenes[1]!.view).toMatchObject({ from: { code: 'WRO' }, to: { code: 'RAK' }, pass: true });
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
