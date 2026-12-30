import { connect, type Db, facts, homes, jobs, legs, media, newId, notes, openDb, people, projects, stops, trips, users } from '@film/db';
import { and, asc, eq } from 'drizzle-orm';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, it } from 'vitest';

import type { Context } from '../context.ts';
import { importJob } from '../jobs/extras.ts';

let db: Db;
const [userId, projectId] = [newId(), newId()];
let server: Server;
let dir: string;

beforeAll(async () => {
  db = await openDb();
  dir = await mkdtemp(path.join(tmpdir(), 'film-import-'));
  process.env.DATA_DIR = dir;
  const picture = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#a43' } }).jpeg().toBuffer();
  server = createServer((request, response) => (request.url === '/a.jpg' ? response.end(picture) : response.writeHead(404).end())).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  await db.insert(users).values({ id: userId, email: `${userId}@example.test`, passwordHash: 'x' });
  await db.insert(homes).values({ userId, name: 'Wrocław', country: 'PL', lat: 51.1, lng: 17.03, shownLat: 51.1, shownLng: 17.03 });
  await db.insert(projects).values({ id: projectId, userId, year: 2026, title: 'Test', settings: {} });
});
afterAll(async () => {
  await db.delete(users).where(eq(users.id, userId));
  server.close();
  await connect().pool.end();
  await rm(dir, { recursive: true, force: true });
});

it('import roku: postoje, przejazdy, ludzie, notatki i zdjęcia; powtórka niczego nie dubluje', async () => {
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const file = {
    format: 'film-roku', version: 1, year: 2026, next: [{ title: 'Gruzja', when: 'maj 2027' }],
    trips: [{
      id: 'ep-1', title: 'Barcelona', start: '2026-10-22', end: '2026-10-26',
      stops: [{ id: 's1', name: 'Hostal Przykład', lat: 41.385, lng: 2.17, from: '2026-10-22', to: '2026-10-26', lodging: true }],
      legs: [{ from: null, to: 's1', mode: 'train' }],
      people: ['Ala', 'Ala '],
      notes: [{ id: 'n', date: '2026-10-23', text: 'Deszcz przez cały dzień.' }],
      photos: [{ url: `${url}/a.jpg`, name: 'a.jpg', at: '2026-10-23T10:00:00.000Z', caption: 'Park' }, { url: `${url}/brak.jpg`, name: 'brak.jpg' }],
    }],
  };
  const run = async () => {
    await mkdir(path.join(dir, 'uploads'), { recursive: true });
    await writeFile(path.join(dir, 'uploads/rok.json'), JSON.stringify(file));
    await importJob({ db, job: { projectId, data: { file: 'uploads/rok.json' } }, progress: async () => undefined, urls: { media: () => '', file: () => '' } } as unknown as Context);
  };
  await run();
  await run();

  const [trip, ...more] = await db.select().from(trips).where(eq(trips.projectId, projectId));
  expect(more).toEqual([]);
  expect(trip).toMatchObject({ title: 'Barcelona', state: 'proposed', source: 'ep' });
  expect(await db.select({ name: stops.name, country: stops.country }).from(stops).where(eq(stops.tripId, trip!.id))).toEqual([{ name: 'Barcelona', country: 'ES' }]);
  const rides = await db.select().from(legs).where(eq(legs.tripId, trip!.id)).orderBy(asc(legs.position));
  expect(rides.map((leg) => leg.mode)).toEqual(['train', 'flight']);
  expect(rides[0]!.km).toBeGreaterThan(1200);
  expect(await db.select({ name: people.name }).from(people).where(eq(people.userId, userId))).toEqual([{ name: 'Ala' }]);
  expect(await db.select().from(notes).where(eq(notes.tripId, trip!.id))).toHaveLength(1);
  const pictures = await db.select().from(media).where(eq(media.projectId, projectId));
  expect(pictures).toHaveLength(1);
  expect(pictures[0]).toMatchObject({ tripId: trip!.id, caption: 'Park' });
  expect(await db.select().from(jobs).where(and(eq(jobs.projectId, projectId), eq(jobs.type, 'media')))).toHaveLength(1);
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  expect(project!.settings.next).toEqual([{ title: 'Gruzja', when: 'maj 2027' }]);
  expect(await db.select().from(facts).where(eq(facts.projectId, projectId))).not.toHaveLength(0);
});
