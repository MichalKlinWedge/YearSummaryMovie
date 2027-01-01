'use client';

import type { FilmProps, VariantPart } from '@film/core';
import type { PlayerRef } from '@remotion/player';
import dynamic from 'next/dynamic';
import { useRef } from 'react';

const Preview = dynamic(() => import('./preview'), { ssr: false, loading: () => <div className="aspect-video animate-pulse rounded-lg bg-sand" /> });

/** Klatki za początkiem fragmentu: zamiast wejścia widać już obraz. */
const INTO = 24;

/** Podgląd jednego sposobu opowieści i jego plan; kliknięcie w plan przewija podgląd. */
export function VariantPreview({ props, parts }: { props: FilmProps; parts: (VariantPart & { clock: string })[] }) {
  const player = useRef<PlayerRef>(null);
  return (
    <>
      <div className="overflow-hidden rounded-xl bg-ink"><Preview props={props} player={player} start={INTO} /></div>
      <section className="card">
        <h2 className="border-b border-line p-4">Co po kolei</h2>
        <ol className="max-h-[34rem] overflow-y-auto p-2">
          {parts.map((part, i) => (
            <li key={part.key}>
              <button type="button" onClick={() => player.current?.seekTo(part.frame + INTO)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-paper">
                <span className="w-6 text-right text-xs text-soft tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{part.label}</span>{part.detail ? <span className="block text-soft">{part.detail}</span> : null}</span>
                <span className="text-xs text-soft tabular-nums">{part.clock}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
