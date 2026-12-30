'use client';

import { useState } from 'react';

import { removeRender, restoreVersion, shareRender, startRender, unshareRender } from '@/actions/film';

import { Act, say, useAct } from './ui';

type Item = { id: string; number: number; quality: 'draft' | 'full'; state: 'queued' | 'running' | 'done' | 'failed'; progress: number; step: string | null; error: string | null; bytes: number | null; seconds: number | null; when: string; sharedUntil: string | null };

export function Renders({ filmId, items, missingVoice, errors }: { filmId: string; items: Item[]; missingVoice: number; errors: number }) {
  const [open, setOpen] = useState<string | null>(items.find((item) => item.state === 'done')?.id ?? null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [pending, act] = useAct();
  return (
    <section className="card mt-6 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto">Pliki wideo</h2>
        <Act run={startRender.bind(null, filmId, 'draft')}>Szybki szkic</Act>
        <Act className="btn btn-main" run={startRender.bind(null, filmId, 'full')}>Zrób film w pełnej jakości</Act>
      </div>
      {errors > 0 || missingVoice > 0 ? <p className="mt-2 text-sm text-clay-deep">{[errors > 0 ? `Sceny z liczbą spoza faktów: ${errors}.` : '', missingVoice > 0 ? `Sceny bez nagrania lektora: ${missingVoice}. Zostaną same napisy.` : ''].filter(Boolean).join(' ')}</p> : null}
      <p className="hint mt-1">Sceny bez zmian nie renderują się drugi raz, więc poprawki idą szybko.</p>
      <ul className="mt-4 divide-y divide-line">
        {items.map((item) => (
          <li key={item.id} className="space-y-3 py-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="font-medium">Wersja {item.number}, {item.quality === 'full' ? 'pełna jakość' : 'szkic'}</span>
              <span className="text-soft tabular-nums">{item.state === 'done' ? `${Math.floor((item.seconds ?? 0) / 60)}:${String(Math.round((item.seconds ?? 0) % 60)).padStart(2, '0')}, ${((item.bytes ?? 0) / 1e6).toFixed(0)} MB` : item.state === 'failed' ? '' : `${Math.round(item.progress * 100)}%${item.step ? `, ${item.step}` : ', czeka'}`}</span>
              {item.state === 'failed' ? <span className="min-w-0 flex-1 text-clay-deep">{item.error}</span> : null}
              <span className="ml-auto flex flex-wrap gap-2">
                {item.state === 'done' ? (
                  <>
                    <button type="button" className="btn" onClick={() => setOpen(open === item.id ? null : item.id)}>{open === item.id ? 'Zwiń' : 'Obejrzyj'}</button>
                    <a className="btn" href={`/api/render/${item.id}?pobierz`}>Pobierz</a>
                    {item.sharedUntil ? <Act run={unshareRender.bind(null, item.id)} ask="Wyłączyć link? Kto go ma, nie obejrzy już filmu.">Wyłącz link (do {new Date(item.sharedUntil).toLocaleDateString('pl')})</Act> : <button type="button" className="btn" disabled={pending} onClick={() => window.confirm('Każdy, kto dostanie link, obejrzy film bez logowania. Link wygaśnie po 30 dniach. Utworzyć?') && act(() => shareRender(item.id, 30), (result) => { if (result.value) setLinks((all) => ({ ...all, [item.id]: new URL(result.value!, window.location.href).href })); })}>Udostępnij</button>}
                  </>
                ) : null}
                <Act className="btn btn-quiet" run={restoreVersion.bind(null, item.id)} ask={`Przywrócić scenariusz z wersji ${item.number}? Obecne sceny znikną z edytora.`}>Przywróć scenariusz</Act>
                {item.state === 'running' ? null : <Act className="btn btn-quiet" run={removeRender.bind(null, item.id)} ask="Usunąć ten plik?">Usuń</Act>}
              </span>
            </div>
            {item.state === 'running' ? <div className="h-1.5 overflow-hidden rounded-full bg-sand"><div className="h-full bg-sea transition-[width]" style={{ width: `${item.progress * 100}%` }} /></div> : null}
            {links[item.id] && item.sharedUntil ? <div className="flex flex-wrap gap-2"><input readOnly className="field min-w-0 flex-1" aria-label="Link do filmu" value={links[item.id]} onFocus={(event) => event.target.select()} /><button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(links[item.id]!).then(() => say('Link skopiowany.'))}>Kopiuj</button><p className="hint w-full">Pełny adres widać tylko teraz.</p></div> : null}
            {open === item.id && item.state === 'done' ? <video controls preload="metadata" src={`/api/render/${item.id}`} className="max-h-[70vh] w-full rounded-lg bg-black" /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
