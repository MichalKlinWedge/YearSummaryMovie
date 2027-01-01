import { eq, max, sql } from 'drizzle-orm';

import type { Db } from './client.ts';
import { aiLimits, aiRuns } from './schema.ts';

/** Dzienne limity modeli. Google nie podaje, ile zostało: zapytania liczy aplikacja, a wysokość limitu zna dopiero z pierwszej odmowy. */

const DAY = 24 * 3_600_000;
/** Doba limitów zaczyna się o północy czasu pacyficznego (w dniu zmiany czasu wynik myli się o godzinę). */
export function quotaDay(now = new Date()): { from: Date; to: Date } {
  const [h, m, s] = now.toLocaleTimeString('en-GB', { timeZone: 'America/Los_Angeles', hourCycle: 'h23' }).split(':').map(Number);
  const from = Math.floor(now.getTime() / 1000) * 1000 - (h! * 3600 + m! * 60 + s!) * 1000;
  return { from: new Date(from), to: new Date(from + DAY) };
}

export const saveLimit = (db: Db, account: number, model: string, daily: number) => db.insert(aiLimits).values({ account, model, daily, hitAt: new Date() }).onDuplicateKeyUpdate({ set: { daily, hitAt: new Date() } });

/** `daily`: `null` = jeszcze nieznany, 0 = model tylko na płatnym poziomie. `spent`: Google dziś odmówił i od tej pory model nie odpowiedział. */
export type ModelQuota = { used: number; daily: number | null; spent: boolean };
export async function modelQuotas(db: Db, account: number, now = new Date()): Promise<Map<string, ModelQuota>> {
  const { from } = quotaDay(now);
  // Klucz jest wspólny, więc liczą się zapytania ze wszystkich lat i od wszystkich użytkowników.
  const [runs, limits] = await Promise.all([
    db.select({ model: aiRuns.model, used: sql<number>`sum(${aiRuns.createdAt} >= ${from})`.mapWith(Number), last: max(aiRuns.createdAt) }).from(aiRuns).where(eq(aiRuns.account, account)).groupBy(aiRuns.model),
    db.select().from(aiLimits).where(eq(aiLimits.account, account)),
  ]);
  const quotas = new Map<string, ModelQuota>(runs.map(({ model, used }) => [model, { used, daily: null, spent: false }]));
  for (const { model, daily, hitAt } of limits) {
    const run = runs.find((each) => each.model === model);
    const answered = Boolean(run?.last && run.last > hitAt);
    const used = run?.used ?? 0;
    // Odpowiedzi ponad limit znaczą, że limit się zmienił, np. po przejściu na płatny poziom.
    const old = used > daily || (daily === 0 && answered);
    quotas.set(model, { used, daily: old ? null : daily, spent: !old && daily > 0 && hitAt >= from && !answered });
  }
  return quotas;
}
