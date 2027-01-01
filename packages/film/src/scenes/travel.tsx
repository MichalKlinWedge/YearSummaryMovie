import { arcLine, boundsOf, type FilmView, fitCamera, type LngLat, sliceLine, TRAVEL_LABEL } from '@film/core';
import { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';

import { ease, enter, linear, mix, number, pop } from '../anim.ts';
import { useLook } from '../context.tsx';
import { FilmMap, type MapState } from '../map.tsx';

type Travel = Extract<FilmView, { type: 'travel' }>;

/** Start pod domem, odjazd kamery, przelot po łuku albo przejazd po trasie i zbliżenie na cel. */
export function TravelScene({ view }: { view: Travel }) {
  const { t, width, height, frames, u, fps, low } = useLook();
  const frame = useCurrentFrame();
  const flight = view.mode === 'flight';
  const line = useMemo<LngLat[]>(() => (view.line && view.line.length > 1 ? view.line : arcLine(view.from, view.to)), [view]);
  const joins = useMemo(() => (view.joins ?? []).map((join) => ({ ...join, line: arcLine(join.from, join.to) })), [view]);
  const whole = useMemo(() => fitCamera(boundsOf([...line, ...joins.flatMap((join) => join.line)])!, width, height, 0.2, 9), [line, joins, width, height]);

  const passFrames = view.pass ? Math.round(fps * 2) : 0;
  const start = passFrames + Math.round(fps * 0.8);
  const end = frames - Math.round(fps * 1.5);
  const progress = ease(frame, start, end);
  const { line: done, at, next } = sliceLine(line, progress);
  // Reszta grupy rusza razem z główną trasą i w tej samej chwili dojeżdża; na powrocie rozjeżdża się do siebie.
  const rest = joins.map((join) => ({ ...join, ...sliceLine(join.line, progress), path: join.line }));
  const leaving = joins.some((join) => join.from.lat === view.from.lat && join.from.lng === view.from.lng);

  // Z bliska na starcie i mecie, szeroko w środku; przy krótkich trasach kamera prawie stoi.
  const near = Math.min(Math.max(whole.zoom + 1.6, flight ? 6.2 : 7.5), 9.5);
  const wide = whole.zoom + (flight ? 0.35 : 0.1);
  const high = Math.min(ease(frame, start - fps * 0.4, start + (end - start) * 0.38), 1 - ease(frame, start + (end - start) * 0.66, end + fps * 0.6));
  const follow = 1 - 0.55 * high;
  const state: MapState = {
    center: [mix(whole.center[0], at[0], follow), mix(whole.center[1], at[1], follow)],
    zoom: mix(near, wide, high),
    pitch: flight ? mix(35, 12, high) : 0,
    lines: [
      { coordinates: line, color: t.label, width: u * 0.3, dash: true, opacity: 0.55 },
      ...rest.flatMap((join) => [{ coordinates: join.path, color: t.label, width: u * 0.3, dash: true, opacity: 0.55 }, { coordinates: join.line, color: t.accent2, width: u * 0.55 }]),
      { coordinates: done, color: t.accent, width: u * 0.7 },
    ],
    pins: [
      ...rest.flatMap((join) => {
        const own = leaving ? join.to : join.from;
        return [{ at: (leaving ? join.path.at(-1) : join.path[0])!, ...(!leaving || progress > 0.93 ? { label: own.name } : {}), color: t.accent2, size: u * 2.1, side: own.lng < (leaving ? view.from : view.to).lng ? ('left' as const) : ('right' as const) }];
      }),
      { at: line[0]!, label: view.from.name, color: t.accent2, size: u * 2.4 },
      { at: line.at(-1)!, ...(progress > 0.93 ? { label: view.to.name } : {}), color: t.accent, size: u * 2.4 },
    ],
    vehicle: { at, next, mode: view.mode, size: u * (flight ? 11 : 9) },
    others: rest.map((join) => ({ at: join.at, next: join.next, mode: join.mode, size: u * (join.mode === 'flight' ? 8.5 : 7), color: t.accent2 })),
  };

  return (
    <AbsoluteFill>
      <FilmMap state={state} />
      <AbsoluteFill style={{ opacity: enter(frame, passFrames) }}>
        <div style={{ position: 'absolute', left: u * 5, bottom: low, background: t.panel, color: t.ink, borderRadius: u * 1.6, padding: `${u * 2}px ${u * 3}px`, boxShadow: '0 10px 40px rgba(0,0,0,.25)' }}>
          <div style={{ font: `500 ${u * 2.2}px ${t.body}`, color: t.soft }}>{[TRAVEL_LABEL[view.mode], view.date].filter(Boolean).join(' · ')}</div>
          <div style={{ font: `700 ${u * 6.4}px ${t.display}`, fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>{number(Math.round(view.km * progress))} <span style={{ fontSize: u * 3.4, color: t.accent }}>km</span></div>
        </div>
      </AbsoluteFill>
      {view.pass ? <BoardingPass view={view} until={passFrames} /> : null}
    </AbsoluteFill>
  );
}

/** Karta pokładowa przed startem; przy końcu odrywa się odcinek i karta odjeżdża w górę. */
function BoardingPass({ view, until }: { view: Travel; until: number }) {
  const { t, u, tall } = useLook();
  const frame = useCurrentFrame();
  const away = ease(frame, until - 8, until + 14);
  if (away >= 1) return null;
  const tear = ease(frame, until - 22, until - 6);
  const cell = (label: string, value: string) => (
    <div>
      <div style={{ font: `500 ${u * 1.5}px ${t.body}`, color: '#8a8176' }}>{label}</div>
      <div style={{ font: `600 ${u * 2.5}px ${t.body}`, color: '#2c2620' }}>{value}</div>
    </div>
  );
  const code = (name: string) => name.normalize('NFD').replace(/ł/gi, 'l').replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase();
  return (
    <AbsoluteFill style={{ background: `rgba(0,0,0,${0.35 * (1 - away)})`, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ display: 'flex', transform: `scale(${(tall ? 0.8 : 1.15) * mix(0.8, 1, pop(frame, 0))}) translateY(${-away * u * 110}px) rotate(-3deg)`, opacity: linear(frame, 0, 6) }}>
        <div style={{ width: u * 66, background: '#fffdf7', borderRadius: `${u * 2}px 0 0 ${u * 2}px`, overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,.35)' }}>
          <div style={{ background: t.accent, color: '#fff', padding: `${u * 1.4}px ${u * 3}px`, font: `700 ${u * 2.3}px ${t.body}` }}>Karta pokładowa</div>
          <div style={{ padding: u * 3 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', font: `700 ${u * 9}px ${t.display}`, color: '#2c2620', lineHeight: 1 }}>
              <span>{view.from.code ?? code(view.from.name)}</span>
              <span style={{ flex: 1, margin: `0 ${u * 2}px`, borderTop: `${u * 0.35}px dashed ${t.accent}` }} />
              <span>{view.to.code ?? code(view.to.name)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', font: `500 ${u * 2}px ${t.body}`, color: '#6d655b', margin: `${u}px 0 ${u * 2.4}px` }}><span>{view.from.name}</span><span>{view.to.name}</span></div>
            <div style={{ display: 'flex', gap: u * 6 }}>{cell('Data', view.date ?? '—')}{cell('Dystans', `${number(Math.round(view.km))} km`)}</div>
          </div>
        </div>
        <div style={{ width: u * 18, background: '#fffdf7', borderLeft: `${u * 0.3}px dashed #cbbfae`, borderRadius: `0 ${u * 2}px ${u * 2}px 0`, padding: u * 2, transformOrigin: '0 100%', transform: `translateX(${tear * u * 3}px) rotate(${tear * 9}deg)`, boxShadow: '0 20px 60px rgba(0,0,0,.35)' }}>
          <div style={{ height: '100%', background: 'repeating-linear-gradient(0deg,#2c2620 0 3px,transparent 3px 7px,#2c2620 7px 12px,transparent 12px 14px)' }} />
        </div>
      </div>
    </AbsoluteFill>
  );
}
