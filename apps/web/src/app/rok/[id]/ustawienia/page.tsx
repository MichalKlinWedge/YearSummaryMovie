import { type Model, modelChoices } from '@film/ai';
import { DETECT, formatNumber } from '@film/core';
import { aiRuns, type ProjectSettings } from '@film/db';
import { eq, sql } from 'drizzle-orm';
import { Suspense } from 'react';

import { removeYear, runJob, saveModels, saveSettings } from '@/actions/year';
import { Act, ActionForm, Field } from '@/components/ui';
import { photoAiAsk } from '@/lib/media';
import { ownProject } from '@/lib/server';

/** Każdy model ma u Google osobny limit, więc po wyczerpaniu jednego inny może jeszcze działać. */
async function Models({ projectId, settings }: { projectId: string; settings: ProjectSettings }) {
  const choices = await modelChoices({ key: process.env.GEMINI_API_KEY!.trim() }).catch(() => null);
  const select = (name: 'aiText' | 'aiSpeech', models: Model[]) => {
    const now = settings[name];
    return (
      <select key={now ?? ''} className="field" name={name} defaultValue={now ?? ''}>
        <option value="">Automatycznie</option>
        {now && !models.some((model) => model.id === now) ? <option value={now}>{now}</option> : null}
        {models.map((model) => <option key={model.id} value={model.id}>{model.name}</option>)}
      </select>
    );
  };
  return (
    <ActionForm action={saveModels.bind(null, projectId)} submit="Zapisz modele" quiet>
      {choices ? null : <p className="text-sm text-clay-deep">Google nie podał listy modeli. Odśwież stronę za chwilę.</p>}
      <Field label="Teksty, koncepcje i zdjęcia">{select('aiText', choices?.text ?? [])}</Field>
      <Field label="Lektor" hint="Dogra tylko brakujące sceny, a inny model może brzmieć trochę inaczej.">{select('aiSpeech', choices?.speech ?? [])}</Field>
    </ActionForm>
  );
}

export default async function YearSettings({ params }: { params: Promise<{ id: string }> }) {
  const { db, project } = await ownProject((await params).id);
  const { settings } = project;
  const usage = await db.select({ purpose: aiRuns.purpose, model: aiRuns.model, n: sql<number>`count(*)`, input: sql<string>`sum(${aiRuns.inputTokens})`, output: sql<string>`sum(${aiRuns.outputTokens})` }).from(aiRuns).where(eq(aiRuns.projectId, project.id)).groupBy(aiRuns.purpose, aiRuns.model).orderBy(aiRuns.purpose, aiRuns.model);
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <section className="card p-5">
        <h1 className="mb-5 text-2xl">Ustawienia roku</h1>
        <ActionForm action={saveSettings.bind(null, project.id)} submit="Zapisz">
          <Field label="Tytuł"><input className="field" name="title" defaultValue={project.title} maxLength={160} required /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Okolice domu (km)" hint="Bliżej to jeszcze nie wyjazd."><input className="field" name="homeKm" type="number" min={1} max={500} defaultValue={settings.homeKm ?? ''} placeholder={String(DETECT.homeKm)} /></Field>
            <Field label="Jednodniowa wycieczka od (km)" hint="Bez noclegu liczy się od tej odległości."><input className="field" name="farKm" type="number" min={1} max={2000} defaultValue={settings.farKm ?? ''} placeholder={String(DETECT.farKm)} /></Field>
          </div>
          <Field label="Kraje odwiedzone wcześniej" hint="Dwuliterowe kody po przecinku. Kraje spoza listy dostaną w filmie pieczątkę „pierwszy raz”."><input className="field" name="knownCountries" defaultValue={(settings.knownCountries ?? []).join(', ')} placeholder="PL, CZ, DE" /></Field>
          <Field label="Plany na kolejny rok" hint="Jeden w wierszu: miejsce | termin. Trafią na tablicę odlotów w końcówce filmu."><textarea className="field" name="next" rows={3} defaultValue={(settings.next ?? []).map((plan) => `${plan.title} | ${plan.when}`).join('\n')} placeholder={`Gruzja | maj ${project.year + 1}`} /></Field>
          <label className="flex gap-3"><input type="checkbox" name="aiPhotos" defaultChecked={settings.aiPhotos === true} className="mt-1 h-4 w-4 accent-clay" /><span><span className="text-sm font-medium">Zgadzam się, żeby AI oceniało zdjęcia</span><span className="hint block">Do Google trafią miniatury zdjęć bez daty i miejsca. Bez zgody o wyborze decydują ostrość i Twoje gwiazdki.</span></span></label>
          <label className="flex gap-3"><input type="checkbox" name="weather" defaultChecked={settings.weather === true} className="mt-1 h-4 w-4 accent-clay" /><span><span className="text-sm font-medium">Pobierz pogodę z tamtych dni</span><span className="hint block">Do Open-Meteo trafią daty i miejsca zaokrąglone do około 10 km.</span></span></label>
        </ActionForm>
        {settings.aiPhotos || settings.weather ? <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-5">{settings.aiPhotos ? <Act run={runJob.bind(null, project.id, 'photos_ai')} ask={await photoAiAsk(db, project.id)}>Oceń zdjęcia teraz</Act> : null}{settings.weather ? <Act run={runJob.bind(null, project.id, 'weather')}>Pobierz pogodę teraz</Act> : null}</div> : null}
      </section>
      <div className="space-y-6">
        {process.env.GEMINI_API_KEY ? (
          <section className="card p-5">
            <h2>Modele AI</h2>
            <p className="hint mt-1 mb-4">Każdy model ma osobny limit. Gdy jeden się wyczerpie, wybierz inny. Jeśli wybrany nie odpowie, aplikacja spróbuje pozostałych. Część modeli, np. Pro, działa tylko na płatnym poziomie.</p>
            <Suspense fallback={<p className="hint">Pobieram listę modeli…</p>}><Models projectId={project.id} settings={settings} /></Suspense>
          </section>
        ) : null}
        <section className="card p-5">
          <h2>Zużycie AI</h2>
          {usage.length === 0 ? <p className="hint mt-2">Jeszcze nic.</p> : (
            <table className="mt-3 w-full text-sm tabular-nums"><thead className="text-left text-soft"><tr><th className="font-medium">Do czego</th><th className="text-right font-medium">Zapytania</th><th className="text-right font-medium">Tokeny</th></tr></thead>
              <tbody>{usage.map((row) => <tr key={`${row.purpose} ${row.model}`} className="border-t border-line align-baseline"><td className="py-1.5">{row.purpose}<span className="hint block">{row.model}</span></td><td className="text-right">{row.n}</td><td className="text-right">{formatNumber(Number(row.input) + Number(row.output))}</td></tr>)}</tbody></table>
          )}
        </section>
        <section className="card p-5">
          <h2>Usuń rok</h2>
          <p className="hint mt-1 mb-4">Znikną zdjęcia wgrane do aplikacji, wyjazdy i filmy z tego roku. Tego nie da się cofnąć.</p>
          <ActionForm action={removeYear.bind(null, project.id)} submit="Usuń rok na stałe" quiet><Field label={`Wpisz ${project.year}`}><input className="field" name="confirm" autoComplete="off" /></Field></ActionForm>
        </section>
      </div>
    </div>
  );
}
