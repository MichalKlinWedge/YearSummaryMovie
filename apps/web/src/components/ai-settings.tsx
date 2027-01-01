import { type Model, modelChoices } from '@film/ai';
import { formatNumber } from '@film/core';
import { aiRuns, type Db, type ModelQuota, modelQuotas, projects, quotaDay, users } from '@film/db';
import { eq, sql } from 'drizzle-orm';
import { Suspense } from 'react';

import { saveModels } from '@/actions/account';
import { ActionForm, Field } from '@/components/ui';

const renewed = () => quotaDay().to.toLocaleTimeString('pl-PL', { timeZone: 'Europe/Warsaw', hour: 'numeric', minute: '2-digit' });
function quotaText({ used, daily, spent }: ModelQuota): string {
  if (daily === 0) return 'tylko na płatnym poziomie';
  if (spent) return `limit ${daily} wyczerpany, wróci o ${renewed()}`;
  return daily === null ? `dziś ${used}` : `dziś ${used} z ${daily}`;
}

/** Zużycie dziennego limitu; bez paska, dopóki Google nie poda wysokości limitu. */
function Quota({ quota }: { quota: ModelQuota }) {
  const part = quota.spent ? 1 : quota.daily ? quota.used / quota.daily : null;
  return (
    <span className="mt-1 block">
      {part === null ? null : <span className="mb-1 block h-1.5 overflow-hidden rounded-full bg-sand"><span className={`block h-full ${part >= 0.8 ? 'bg-clay' : 'bg-sea'}`} style={{ width: `${part * 100}%` }} /></span>}
      <span className={`block text-xs ${quota.spent ? 'font-medium text-clay-deep' : 'text-soft'}`}>{quotaText(quota)}</span>
    </span>
  );
}

type Chosen = { aiText: string | null; aiSpeech: string | null };
/** Każdy model ma u Google osobny limit, więc po wyczerpaniu jednego inny może jeszcze działać. */
async function Models({ chosen, quotas }: { chosen: Chosen; quotas: ReadonlyMap<string, ModelQuota> }) {
  const choices = await modelChoices({ key: process.env.GEMINI_API_KEY!.trim() }).catch(() => null);
  const known = (id: string) => {
    const quota = quotas.get(id);
    return quota && (quota.daily !== null || quota.used > 0) ? ` (${quotaText(quota)})` : '';
  };
  const select = (name: 'aiText' | 'aiSpeech', models: Model[]) => {
    const now = chosen[name];
    return (
      <select key={now ?? ''} className="field" name={name} defaultValue={now ?? ''}>
        <option value="">Automatycznie</option>
        {now && !models.some((model) => model.id === now) ? <option value={now}>{now}{known(now)}</option> : null}
        {models.map((model) => <option key={model.id} value={model.id}>{model.name}{known(model.id)}</option>)}
      </select>
    );
  };
  return (
    <ActionForm action={saveModels} submit="Zapisz modele">
      {choices ? null : <p className="text-sm text-clay-deep">Google nie podał listy modeli. Odśwież stronę za chwilę.</p>}
      <Field label="Teksty, koncepcje i zdjęcia">{select('aiText', choices?.text ?? [])}</Field>
      <Field label="Lektor" hint="Dogra tylko brakujące sceny. Gdy dzienny limit się wyczerpie, sam przejdzie na kolejny darmowy model, który może brzmieć trochę inaczej.">{select('aiSpeech', choices?.speech ?? [])}</Field>
    </ActionForm>
  );
}

/** Wybór modeli i zużycie ze wszystkich lat konta. */
export async function AiSettings({ db, userId }: { db: Db; userId: string }) {
  const [[chosen], quotas, usage] = await Promise.all([
    db.select({ aiText: users.aiText, aiSpeech: users.aiSpeech }).from(users).where(eq(users.id, userId)),
    modelQuotas(db),
    db.select({ purposes: sql<string>`group_concat(distinct ${aiRuns.purpose} order by ${aiRuns.purpose} separator ', ')`, model: aiRuns.model, n: sql<number>`count(*)`, input: sql<string>`sum(${aiRuns.inputTokens})`, output: sql<string>`sum(${aiRuns.outputTokens})` }).from(aiRuns).innerJoin(projects, eq(projects.id, aiRuns.projectId)).where(eq(projects.userId, userId)).groupBy(aiRuns.model).orderBy(aiRuns.model),
  ]);
  return (
    <>
      {process.env.GEMINI_API_KEY ? (
        <section className="card p-5">
          <h2>Modele AI</h2>
          <p className="hint mt-1 mb-4">Każdy model ma osobny limit. Gdy jeden się wyczerpie, wybierz inny. Jeśli wybrany nie odpowie, aplikacja spróbuje pozostałych. Część modeli, np. Pro, działa tylko na płatnym poziomie.</p>
          <Suspense fallback={<p className="hint">Pobieram listę modeli…</p>}><Models chosen={chosen!} quotas={quotas} /></Suspense>
        </section>
      ) : null}
      <section className="card p-5">
        <h2>Zużycie AI</h2>
        <p className="hint mt-1">Zapytania i tokeny ze wszystkich Twoich lat. Limit jest wspólny dla całej aplikacji, a jego wysokość Google podaje dopiero przy pierwszej odmowie.</p>
        {usage.length === 0 ? <p className="hint mt-2">Jeszcze nic.</p> : (
          <table className="mt-3 w-full text-sm tabular-nums"><thead className="text-left text-soft"><tr><th className="font-medium">Model</th><th className="text-right font-medium">Zapytania</th><th className="text-right font-medium">Tokeny</th></tr></thead>
            <tbody>{usage.map((row) => <tr key={row.model} className="border-t border-line align-baseline"><td className="py-2">{row.model}<span className="hint block">{row.purposes}</span><Quota quota={quotas.get(row.model) ?? { used: 0, daily: null, spent: false }} /></td><td className="text-right">{row.n}</td><td className="text-right">{formatNumber(Number(row.input) + Number(row.output))}</td></tr>)}</tbody></table>
        )}
      </section>
    </>
  );
}
