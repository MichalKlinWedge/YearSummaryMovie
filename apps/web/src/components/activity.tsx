'use client';

import type { Activity as Item } from '@film/db';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { hideFailed } from '@/actions/year';

const LABEL: Record<Item['type'], string> = { media: 'Opracowanie plików', detect: 'Szukanie wyjazdów', photos_ai: 'AI ogląda zdjęcia', concepts: 'Dobieranie koncepcji', script: 'Pisanie tekstów', voice: 'Nagrywanie lektora', render: 'Renderowanie filmu', import_ep: 'Import roku', weather: 'Pobieranie pogody', beat: 'Przygotowanie muzyki', facts: 'AI układa fakty' };

const stateOf = (items: Item[]) => JSON.stringify(items.map((item) => [item.type, item.count, item.state]));

/** Pasek pracy w tle. Gdy któreś zadanie się kończy, ekran sam się odświeża. */
export function Activity({ projectId, first }: { projectId: string; first: Item[] }) {
  const router = useRouter();
  const [items, setItems] = useState(first);
  const [closed, setClosed] = useState<string[]>([]);
  const before = useRef('');
  // Zadanie krótsze niż przerwa między pytaniami widać tylko w danych z odświeżonej strony.
  useEffect(() => {
    before.current = stateOf(first);
    setItems(first);
  }, [first]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const look = async () => {
      if (!document.hidden) {
        const next = await fetch(`/api/rok/${projectId}/stan`).then((response) => (response.ok ? (response.json() as Promise<Item[]>) : null)).catch(() => null);
        if (gone) return;
        if (next) {
          const now = stateOf(next);
          setItems(next);
          if (now !== before.current) router.refresh();
          before.current = now;
        }
      }
      timer = setTimeout(() => void look(), 1800);
    };
    timer = setTimeout(() => void look(), 800);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [projectId, router]);
  const shown = items.filter((item) => !closed.includes(item.id));
  if (shown.length === 0) return null;
  return (
    <div className="mb-6 space-y-2" aria-live="polite">
      {shown.map((item) => (
        <div key={item.id} className={`card flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm ${item.state === 'failed' ? 'border-clay' : ''}`}>
          <span className="font-medium">{LABEL[item.type]}{item.count > 1 ? ` (${item.count})` : ''}</span>
          {item.state === 'failed' ? <span className="min-w-0 flex-1 basis-56 break-words text-clay-deep">{item.error}</span> : (
            <>
              <span className="min-w-0 break-words text-soft tabular-nums">{item.error ? `${item.error} Spróbuję ponownie.` : (item.step ?? (item.state === 'queued' ? 'czeka na workera' : 'trwa'))}</span>
              <span className="ml-auto h-1.5 w-32 overflow-hidden rounded-full bg-sand"><span className="block h-full bg-sea transition-[width]" style={{ width: `${Math.max(3, item.progress * 100)}%` }} /></span>
            </>
          )}
          {item.state === 'failed' ? <button type="button" className="btn btn-quiet" onClick={() => { setClosed((all) => [...all, item.id]); void hideFailed(projectId, item.id); }}>Ukryj</button> : null}
        </div>
      ))}
    </div>
  );
}
