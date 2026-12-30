import { and, asc, eq, inArray, lt, lte, or, sql } from 'drizzle-orm';

import type { Db } from './client.ts';
import { jobs, type JobType, newId } from './schema.ts';

/** Kolejka w MySQL: `FOR UPDATE SKIP LOCKED`, blokada na czas i wznowienie zadania po padniętym workerze. */

export type Job = typeof jobs.$inferSelect;
const LOCK_MS = 60_000;
const MAX_ATTEMPTS = 4;

/** Zadanie do kolejki; `once` nie dokłada drugiego czekającego zadania tego samego rodzaju i danych. */
export async function enqueue(db: Db, projectId: string, type: JobType, data: Record<string, unknown> = {}, options: { once?: boolean; delayMs?: number } = {}): Promise<string> {
  if (options.once) {
    const waiting = await db.select({ id: jobs.id, data: jobs.data }).from(jobs).where(and(eq(jobs.projectId, projectId), eq(jobs.type, type), eq(jobs.state, 'queued')));
    const same = waiting.find((job) => sameData(job.data, data));
    if (same) return same.id;
  }
  const id = newId();
  await db.insert(jobs).values({ id, projectId, type, data, runAfter: new Date(Date.now() + (options.delayMs ?? 0)) });
  return id;
}

/** MySQL oddaje klucze obiektu JSON we własnej kolejności. */
const sameData = (a: Record<string, unknown>, b: Record<string, unknown>) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

export async function claim(db: Db, types: readonly JobType[]): Promise<Job | null> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [job] = await tx.select().from(jobs)
      .where(and(inArray(jobs.type, [...types]), or(and(eq(jobs.state, 'queued'), lte(jobs.runAfter, now)), and(eq(jobs.state, 'running'), lt(jobs.lockedUntil, now)))))
      .orderBy(asc(jobs.runAfter)).limit(1).for('update', { skipLocked: true });
    if (!job) return null;
    await tx.update(jobs).set({ state: 'running', attempts: job.attempts + 1, lockedUntil: new Date(now.getTime() + LOCK_MS), error: null }).where(eq(jobs.id, job.id));
    return { ...job, attempts: job.attempts + 1, state: 'running' };
  });
}

export const heartbeat = (db: Db, id: string, change: { progress?: number; step?: string } = {}) => db.update(jobs).set({ ...change, lockedUntil: new Date(Date.now() + LOCK_MS) }).where(eq(jobs.id, id));
export const finish = (db: Db, id: string) => db.update(jobs).set({ state: 'done', progress: 1, lockedUntil: null }).where(eq(jobs.id, id));

/** Błąd, którego powtórka nie naprawi (zły plik, brak klucza). */
export class FatalError extends Error {}

/** Odłożenie na później bez liczenia próby (limit AI) albo ponowienie z rosnącą przerwą. Zwraca, czy to koniec prób. */
export async function fail(db: Db, job: Job, error: unknown, retryAfterMs?: number): Promise<boolean> {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
  const over = error instanceof FatalError || (retryAfterMs === undefined && job.attempts >= MAX_ATTEMPTS);
  await db.update(jobs).set(over
    ? { state: 'failed', error: message, lockedUntil: null }
    : { state: 'queued', error: message, lockedUntil: null, attempts: retryAfterMs === undefined ? job.attempts : job.attempts - 1, runAfter: new Date(Date.now() + (retryAfterMs ?? 5_000 * 3 ** (job.attempts - 1))) }).where(eq(jobs.id, job.id));
  return over;
}

export type Activity = { id: string; type: JobType; state: Job['state']; step: string | null; progress: number; error: string | null; count: number };
/** Co się dzieje w projekcie: trwające i czekające zadania (zgrupowane) oraz błędy z ostatniej doby. */
export async function activity(db: Db, projectId: string): Promise<Activity[]> {
  const rows = await db.select().from(jobs).where(and(eq(jobs.projectId, projectId), or(inArray(jobs.state, ['queued', 'running']), and(eq(jobs.state, 'failed'), sql`${jobs.updatedAt} > utc_timestamp() - interval 1 day`)))).orderBy(asc(jobs.createdAt));
  const groups = new Map<string, Activity>();
  for (const job of rows) {
    const key = `${job.type}:${job.state === 'failed' ? `f${job.error}` : 'live'}`;
    const seen = groups.get(key);
    if (!seen) groups.set(key, { id: job.id, type: job.type, state: job.state, step: job.step, progress: job.progress, error: job.error, count: 1 });
    else {
      seen.count += 1;
      if (job.state === 'running') Object.assign(seen, { state: job.state, step: job.step, progress: job.progress });
    }
  }
  return [...groups.values()];
}
