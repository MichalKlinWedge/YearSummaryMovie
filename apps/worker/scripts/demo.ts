/**
 * Pokazowy rok na zmyślonych zdjęciach: konto z .env.example, dom, zdjęcia w kolejce.
 * `node --env-file=../../.env scripts/demo.ts` (worker musi działać albo ruszyć później).
 */
import { addMedia, dataFile, fileKind, homes, newId, openDb, projects, tempFile, users } from '@film/db';
import { eq } from 'drizzle-orm';
import { randomBytes, scryptSync } from 'node:crypto';
import { copyFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import { demoPhotos } from './demo-photos.ts';

const email = process.env.DEMO_EMAIL, password = process.env.DEMO_PASSWORD;
if (!email || !password) throw new Error('Ustaw DEMO_EMAIL i DEMO_PASSWORD (wzór w .env.example).');
const db = await openDb();
const folder = dataFile('cache/demo');
if ((await readdir(folder).catch(() => [])).length === 0) await demoPhotos(folder);
await db.delete(users).where(eq(users.email, email));
const [userId, projectId, salt] = [newId(), newId(), randomBytes(16)];
await db.insert(users).values({ id: userId, email, passwordHash: `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`, role: 'admin' });
await db.insert(homes).values({ userId, name: 'Wrocław', country: 'PL', lat: 51.108, lng: 17.04, shownLat: 51.11, shownLng: 17.03 });
await db.insert(projects).values({ id: projectId, userId, year: 2026, title: 'Nasz rok 2026', settings: { knownCountries: ['PL', 'CZ'] } });
for (const name of (await readdir(folder)).filter((each) => fileKind(each) === 'photo')) {
  const temp = await tempFile();
  await copyFile(path.join(folder, name), temp);
  await addMedia(db, projectId, temp, name);
}
console.log(projectId);
process.exit(0);
