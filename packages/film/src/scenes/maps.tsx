import { arcLine, boundsOf, EARTH_KM, type FilmView, fitCamera, type LngLat, sliceLine } from '@film/core';
import isoCountries from 'i18n-iso-countries';
import { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';

import { ease, enter, linear, mix, number } from '../anim.ts';
import { useLook } from '../context.tsx';
import { countryCenter } from '../countries.ts';
import { FilmMap, type MapState } from '../map.tsx';
import { Stamp } from '../parts.tsx';

type Of<T extends FilmView['type']> = { view: Extract<FilmView, { type: T }> };

function TopTitle({ text, from = 0 }: { text: string; from?: number }) {
  const { t, u } = useLook();
  const k = enter(useCurrentFrame(), from);
  return <div style={{ position: 'absolute', left: 0, right: 0, top: u * 5, textAlign: 'center', opacity: k, transform: `translateY(${(k - 1) * u * 3}px)` }}><span style={{ display: 'inline-block', background: t.panel, color: t.ink, font: `700 ${u * 5}px ${t.display}`, padding: `${u * 1.2}px ${u * 3.4}px`, borderRadius: u * 1.4, boxShadow: '0 8px 30px rgba(0,0,0,.18)' }}>{text}</span></div>;
}

/** Finał: kamera odjeżdża z domu, a trasy wszystkich wyjazdów wybiegają z niego jedna po drugiej. */
export function StarScene({ view }: Of<'star'>) {
  const { t, u, width, height, frames, tall } = useLook();
  const frame = useCurrentFrame();
  const home: LngLat = [view.home.lng, view.home.lat];
  const lines = useMemo(() => view.trips.map((trip) => arcLine(view.home, trip, 48)), [view]);
  const all = useMemo(() => fitCamera(boundsOf(lines.flat())!, width, height, tall ? 0.16 : 0.21, 8), [lines, width, height, tall]);
  const out = ease(frame, 6, frames * 0.6);
  const step = Math.min(14, (frames * 0.45) / lines.length);
  const state: MapState = {
    center: [mix(home[0], all.center[0], out), mix(home[1], all.center[1], out)],
    zoom: mix(Math.min(all.zoom + 3, 9), all.zoom, out),
    lines: lines.map((line, i) => ({ coordinates: sliceLine(line, ease(frame, 14 + i * step, 50 + i * step)).line, color: i % 2 === 0 ? t.accent : t.accent2, width: u * 0.6, opacity: frame > 14 + i * step ? 1 : 0 })),
    pins: [
      ...view.trips.flatMap((trip, i) => (frame > 46 + i * step ? [{ at: [trip.lng, trip.lat] as LngLat, label: view.trips.length <= 14 ? trip.name : '', color: t.accent, size: u * 2.1, side: !tall && trip.lng < view.home.lng ? ('left' as const) : ('right' as const) }] : [])),
      { at: home, color: t.ink, size: u * 3.2 },
    ],
  };
  return <AbsoluteFill><FilmMap state={state} labels={false} /><TopTitle text={view.heading} from={10} /></AbsoluteFill>;
}

/** Kraje kolorują się po kolei, a nowe dostają pieczątkę. */
export function CountriesScene({ view }: Of<'countries'>) {
  const { u, width, height, frames, tall, low } = useLook();
  const frame = useCurrentFrame();
  const camera = useMemo(() => {
    const centers = view.items.flatMap((item): LngLat[] => {
      const center = countryCenter(item.code);
      return center ? [center] : [];
    });
    const box = boundsOf(centers) ?? [-10, 35, 30, 60];
    return fitCamera([box[0] - 7, Math.max(box[1] - 5, -75), box[2] + 7, Math.min(box[3] + 5, 80)], width, height, 0.12, 5);
  }, [view, width, height]);
  const step = Math.min(16, (frames - 60) / view.items.length);
  const stamps = view.items.filter((item) => item.isNew).slice(0, tall ? 3 : 5);
  return (
    <AbsoluteFill>
      <FilmMap state={{ ...camera, zoom: camera.zoom + 0.25 * ease(frame, 0, frames), countries: Object.fromEntries(view.items.filter((item) => isoCountries.alpha2ToNumeric(item.code)).map((item, i) => [item.code, Math.round(0.72 * enter(frame, 12 + i * step) * 50) / 50])) }} />
      <TopTitle text={view.heading} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: low, display: 'flex', justifyContent: 'center', gap: u * 3 }}>
        {stamps.map((item, i) => <Stamp key={item.code} text={item.name} from={Math.round(24 + view.items.indexOf(item) * step)} size={u * 21} angle={i % 2 === 0 ? -10 : 8} />)}
      </div>
    </AbsoluteFill>
  );
}

/** Globus się obraca, a linia okrąża Ziemię tyle razy, ile wyszło kilometrów. */
export function EarthScene({ view }: Of<'earth'>) {
  const { t, u, width, height, frames, low } = useLook();
  const frame = useCurrentFrame();
  const turns = view.km / EARTH_KM;
  const k = ease(frame, 10, frames - 34);
  // Najwyżej dwa pełne obroty kamery, żeby globus nie wirował.
  const spin = 360 * Math.min(turns, 2) * k;
  const lat = 18;
  const drawn = Math.min(360 * turns * k, 360);
  const parts = Math.max(2, Math.ceil(drawn / 4));
  const line = Array.from({ length: parts + 1 }, (_, i): LngLat => [-20 + spin - drawn + (drawn * i) / parts, lat]);
  const zoom = Math.log2((Math.min(width, height) * 0.8 * Math.PI) / 512);
  return (
    <AbsoluteFill>
      <FilmMap state={{ center: [-20 + spin, 12], zoom, lines: [{ coordinates: line, color: t.accent, width: u * 1.1 }], vehicle: { at: [-20 + spin, lat], next: [-10 + spin, lat], mode: 'flight', size: u * 11 } }} labels={false} />
      <div style={{ position: 'absolute', left: u * 6, bottom: low, background: t.panel, borderRadius: u * 1.6, padding: `${u * 2.2}px ${u * 3.4}px`, opacity: enter(frame, 8) }}>
        <div style={{ font: `700 ${u * 8.5}px ${t.display}`, color: t.accent, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{number(Math.round(view.km * k))} km</div>
        <div style={{ font: `500 ${u * 2.8}px ${t.body}`, color: t.ink, marginTop: u }}>{number(Math.round(turns * k * 10) / 10, 1)} obwodu Ziemi</div>
      </div>
    </AbsoluteFill>
  );
}

/** Szlak ze śladu GPX i profil wysokości, które rysują się razem. */
export function TrackScene({ view }: Of<'track'>) {
  const { t, u, width, height, frames, tall, low } = useLook();
  const frame = useCurrentFrame();
  const camera = useMemo(() => fitCamera(boundsOf(view.line)!, width, height, 0.24, 14), [view, width, height]);
  const k = ease(frame, 16, frames - 26);
  const { line, at, next } = sliceLine(view.line, k);
  const profile = view.profile && view.profile.length > 2 ? view.profile : null;
  const [w, h] = [u * (tall ? 84 : 78), u * 15];
  const chart = profile && (() => {
    const [low, high] = [Math.min(...profile.map((point) => point.ele)), Math.max(...profile.map((point) => point.ele))];
    const total = profile.at(-1)!.km || 1;
    const spot = (point: { km: number; ele: number }) => [(point.km / total) * w, h - ((point.ele - low) / Math.max(high - low, 1)) * h * 0.92] as const;
    const path = profile.map((point) => spot(point).join(',')).join(' L');
    const here = profile.findLast((point) => point.km <= total * k) ?? profile[0]!;
    return { path, here: spot(here), ele: here.ele };
  })();
  return (
    <AbsoluteFill>
      <FilmMap state={{ center: camera.center, zoom: camera.zoom + 0.3 * linear(frame, 0, frames), pitch: 45, bearing: mix(-14, 14, linear(frame, 0, frames)), lines: [{ coordinates: view.line, color: '#ffffff', width: u * 0.9, opacity: 0.65 }, { coordinates: line, color: t.accent, width: u * 0.9 }], vehicle: { at, next, mode: 'walk', size: u * 8 } }} />
      <TopTitle text={view.heading} />
      <div style={{ position: 'absolute', left: u * 5, bottom: low, background: t.panel, borderRadius: u * 1.6, padding: u * 2.4, color: t.ink, opacity: enter(frame, 8) }}>
        <div style={{ display: 'flex', gap: u * 5, font: `700 ${u * 4.6}px ${t.display}`, fontVariantNumeric: 'tabular-nums' }}>
          <span>{number(view.km * k, 1)} km</span>
          {view.ascentM ? <span style={{ color: t.accent }}>↑ {number(Math.round(view.ascentM * k))} m</span> : null}
          {chart ? <span style={{ color: t.soft }}>{number(chart.ele)} m n.p.m.</span> : null}
        </div>
        {chart ? (
          <svg width={w} height={h} style={{ marginTop: u * 1.6, display: 'block', overflow: 'visible' }}>
            <path d={`M${chart.path} L${w},${h} L0,${h}Z`} fill={t.border} opacity={0.3} />
            <clipPath id="przebyte"><rect width={chart.here[0]} height={h} /></clipPath>
            <path d={`M${chart.path} L${w},${h} L0,${h}Z`} fill={t.accent} opacity={0.55} clipPath="url(#przebyte)" />
            <circle cx={chart.here[0]} cy={chart.here[1]} r={u * 0.9} fill={t.accent} stroke="#fff" strokeWidth={u * 0.3} />
          </svg>
        ) : null}
      </div>
    </AbsoluteFill>
  );
}
