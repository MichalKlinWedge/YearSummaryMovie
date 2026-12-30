'use client';

import { useState } from 'react';

import { editMedia, removeMedia } from '@/actions/year';

import { Act, useAct } from './ui';

export type GridItem = { id: string; type: 'photo' | 'video'; name: string; when: string | null; favorite: boolean; hidden: boolean; why: string | null; caption: string | null; tripId: string | null; guessed: boolean; description: string | null; ready: boolean; error: string | null };
const WHY: Record<string, string> = { duplicate: 'powtórka', blurry: 'nieostre', user: 'ukryte' };

/** Siatka zdjęć: gwiazdka daje pierwszeństwo w filmie, ukryte do niego nie wchodzą. */
export function MediaGrid({ items, trips = [] }: { items: GridItem[]; trips?: { id: string; title: string }[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [pending, act] = useAct();
  const current = items.find((item) => item.id === open);
  return (
    <>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
        {items.map((item) => (
          <li key={item.id} className="relative">
            <button type="button" onClick={() => setOpen(item.id)} className="block aspect-square w-full overflow-hidden rounded-lg bg-sand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {item.ready ? <img src={`/api/media/${item.id}/thumb.jpg`} alt={item.caption ?? item.description ?? item.name} loading="lazy" className={`h-full w-full object-cover ${item.hidden ? 'opacity-35 grayscale' : ''}`} /> : <span className="flex h-full items-center justify-center p-2 text-xs text-soft">{item.error ?? 'w kolejce'}</span>}
            </button>
            {item.hidden || item.type === 'video' || item.guessed ? <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-ink/80 px-1.5 py-0.5 text-xs text-white">{item.hidden ? WHY[item.why ?? 'user'] : item.type === 'video' ? 'klip' : 'bez GPS'}</span> : null}
            {item.ready ? <button type="button" disabled={pending} aria-pressed={item.favorite} aria-label={item.favorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'} onClick={() => act(() => editMedia(item.id, { favorite: !item.favorite }))} className={`absolute top-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-full ${item.favorite ? 'bg-clay text-white' : 'bg-ink/45 text-white hover:bg-ink/70'}`}><svg width="16" height="16" viewBox="0 0 24 24" fill={item.favorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"><path d="M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z" strokeLinejoin="round" /></svg></button> : null}
          </li>
        ))}
      </ul>
      {current ? (
        <div role="dialog" aria-modal aria-label={current.name} className="fixed inset-0 z-40 flex items-center justify-center bg-ink/75 p-4" onClick={(event) => event.target === event.currentTarget && setOpen(null)} onKeyDown={(event) => event.key === 'Escape' && setOpen(null)}>
          <div className="card flex max-h-full w-full max-w-4xl flex-col overflow-auto">
            {current.ready ? current.type === 'video' ? <video src={`/api/media/${current.id}/film.mp4`} controls className="max-h-[60vh] bg-black" /> : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/media/${current.id}/film.jpg`} alt={current.caption ?? current.name} className="max-h-[60vh] w-full bg-black object-contain" />
            ) : null}
            <div className="space-y-3 p-4">
              <p className="hint">{current.name}{current.when ? `, ${current.when.replace('T', ' ').slice(0, 16)}` : ', bez daty'}{current.description ? `. AI widzi: ${current.description}` : ''}</p>
              <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); const caption = String(new FormData(event.currentTarget).get('caption')); act(() => editMedia(current.id, { caption })); }}>
                <input key={current.id} autoFocus className="field" name="caption" defaultValue={current.caption ?? ''} placeholder="Podpis w filmie" aria-label="Podpis w filmie" maxLength={120} /><button className="btn" disabled={pending}>Zapisz podpis</button>
              </form>
              <div className="flex flex-wrap items-center gap-2">
                <Act run={editMedia.bind(null, current.id, { hidden: !current.hidden })}>{current.hidden ? 'Pokaż w filmie' : 'Nie pokazuj w filmie'}</Act>
                {trips.length > 0 ? <select className="field w-auto" aria-label="Wyjazd" value={current.tripId ?? ''} disabled={pending} onChange={(event) => act(() => editMedia(current.id, { tripId: event.target.value || null }))}><option value="">Bez wyjazdu</option>{trips.map((trip) => <option key={trip.id} value={trip.id}>{trip.title}</option>)}</select> : null}
                <Act className="btn btn-quiet" run={() => removeMedia(current.id)} ask="Usunąć ten plik z aplikacji? Oryginał w Twoim folderze zostaje.">Usuń</Act>
                <button type="button" className="btn btn-main ml-auto" onClick={() => setOpen(null)}>Zamknij</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
