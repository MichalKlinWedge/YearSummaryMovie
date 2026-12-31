import { eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { aiLimits, aiRuns, connect, type Db, modelQuotas, newId, openDb, projects, quotaDay, saveLimit, users } from '../index.ts';

let db: Db;
const [userId, projectId] = [newId(), newId()];
const name = (model: string) => `test-${userId.slice(-12)}-${model}`;
const run = (model: string, createdAt: Date) => ({ projectId, purpose: 'test', model: name(model), inputTokens: 1, outputTokens: 1, ok: true, createdAt });

beforeAll(async () => {
  db = await openDb();
  await db.insert(users).values({ id: userId, email: `test-${userId}@example.test`, passwordHash: 'x' });
  await db.insert(projects).values({ id: projectId, userId, year: 2026, title: 'Limity', settings: {} });
});
afterAll(async () => {
  await db.delete(aiLimits).where(like(aiLimits.model, name('%')));
  await db.delete(users).where(eq(users.id, userId));
  await connect().pool.end();
});

it('doba limitów zaczyna się o północy w Kalifornii', () => {
  expect(quotaDay(new Date('2026-12-31T17:30:15.400Z'))).toEqual({ from: new Date('2026-12-31T08:00:00Z'), to: new Date('2027-01-01T08:00:00Z') });
  expect(quotaDay(new Date('2026-07-10T06:59:59Z')).from).toEqual(new Date('2026-07-09T07:00:00Z'));
});

it('liczy dzisiejsze zapytania i pamięta odmowę do końca doby', async () => {
  const now = new Date();
  const [yesterday, earlier] = [new Date(quotaDay(now).from.getTime() - 60_000), new Date(now.getTime() - 1000)];
  await db.insert(aiRuns).values([run('a', yesterday), run('a', earlier), run('b', yesterday), run('c', earlier), run('c', earlier)]);
  await saveLimit(db, name('a'), 5);
  await saveLimit(db, name('a'), 10);
  await saveLimit(db, name('c'), 1);
  await saveLimit(db, name('pro'), 0);
  const today = await modelQuotas(db, now);
  expect(today.get(name('a'))).toEqual({ used: 1, daily: 10, spent: true });
  expect(today.get(name('b'))).toEqual({ used: 0, daily: null, spent: false });
  expect(today.get(name('c'))).toEqual({ used: 2, daily: null, spent: false });
  expect(today.get(name('pro'))).toEqual({ used: 0, daily: 0, spent: false });
  expect((await modelQuotas(db, new Date(now.getTime() + 24 * 3_600_000))).get(name('a'))).toEqual({ used: 0, daily: 10, spent: false });
});
