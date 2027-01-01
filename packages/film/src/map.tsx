import 'maplibre-gl/dist/maplibre-gl.css';

import { type LngLat, MAP_CREDIT, type TravelMode } from '@film/core';
import * as maplibre from 'maplibre-gl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, getRemotionEnvironment, useDelayRender } from 'remotion';

import { useLook } from './context.tsx';
import { mapStyle } from './theme.ts';
import { countryShapes } from './countries.ts';
import { Vehicle } from './vehicle.tsx';

/**
 * Mapa sceny. Stan na daną klatkę liczy scena (`MapState`), a mapa tylko go ustawia: w renderze każda klatka czeka,
 * aż kafle i napisy się wczytają (`idle`), więc film nie ma pustych pól i wychodzi za każdym razem taki sam.
 */

export type MapLine = { coordinates: LngLat[]; color: string; width: number; dash?: boolean; opacity?: number };
export type MapPin = { at: LngLat; label?: string; color: string; size: number; side?: 'left' | 'right' };
export type MapVehicle = { at: LngLat; next: LngLat; mode: TravelMode; size: number; color?: string };
export type MapState = {
  center: LngLat;
  zoom: number;
  pitch?: number;
  bearing?: number;
  lines?: MapLine[];
  pins?: MapPin[];
  /** Pojazd w punkcie `at`, obrócony w stronę `next`. */
  vehicle?: MapVehicle;
  /** Pojazdy reszty grupy. */
  others?: MapVehicle[];
  /** Kraje do pokolorowania: kod ISO → krycie. */
  countries?: Record<string, number>;
};

const vehiclesOf = (state: MapState) => [...(state.others ?? []), ...(state.vehicle ? [state.vehicle] : [])];
const EMPTY = { type: 'FeatureCollection', features: [] } as const;
let workerReady = false;

const lineData = (lines: readonly MapLine[]) => ({
  type: 'FeatureCollection' as const,
  features: lines.filter((line) => line.coordinates.length > 1).map((line) => ({
    type: 'Feature' as const,
    properties: { color: line.color, width: line.width, dash: line.dash === true, opacity: line.opacity ?? 1 },
    geometry: { type: 'LineString' as const, coordinates: line.coordinates },
  })),
});

export function FilmMap({ state, labels = true }: { state: MapState; labels?: boolean }) {
  const { t, mapBase, width, height, u } = useLook();
  const box = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibre.Map | null>(null);
  const { delayRender, continueRender } = useDelayRender();
  const [loading] = useState(() => delayRender('Wczytanie mapy', { timeoutInMilliseconds: 60_000, retries: 2 }));
  const first = useRef(state);

  useEffect(() => {
    if (box.current === null) return;
    if (!workerReady) {
      maplibre.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);
      workerReady = true;
    }
    const made = new maplibre.Map({
      container: box.current,
      style: mapStyle(t, mapBase, labels),
      center: first.current.center,
      zoom: first.current.zoom,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      maxPitch: 70,
      canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
      pixelRatio: 1,
    });
    let gone = false;
    made.once('load', () => {
      if (gone) return;
      const under = made.getLayer('city') ? 'city' : undefined;
      made.addSource('countries', { type: 'geojson', data: EMPTY as never });
      made.addLayer({ id: 'countries', type: 'fill', source: 'countries', paint: { 'fill-color': t.accent, 'fill-opacity': ['get', 'opacity'] } }, made.getLayer('border') ? 'border' : undefined);
      made.addSource('lines', { type: 'geojson', data: EMPTY as never });
      const look = { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-opacity': ['get', 'opacity'] } as never;
      made.addLayer({ id: 'lines-dash', type: 'line', source: 'lines', filter: ['get', 'dash'], layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { ...(look as object), 'line-dasharray': [1.6, 1.4] } as never }, under);
      made.addLayer({ id: 'lines', type: 'line', source: 'lines', filter: ['!', ['get', 'dash']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: look }, under);
      setMap(made);
      continueRender(loading);
    });
    return () => {
      gone = true;
      // Podgląd odmontowuje sceny, a kontekstów WebGL jest w karcie najwyżej kilkanaście.
      if (!getRemotionEnvironment().isRendering) made.remove();
    };
    // Mapa powstaje raz na scenę; motyw i adres kafli zmieniają `key` w `Scene`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lines = JSON.stringify(state.lines ?? []);
  const countries = JSON.stringify(state.countries ?? {});
  const drawn = useRef({ lines: '', countries: '' });

  useLayoutEffect(() => {
    if (map === null) return;
    const handle = delayRender('Klatka mapy', { timeoutInMilliseconds: 60_000, retries: 2 });
    map.jumpTo({ center: state.center, zoom: state.zoom, pitch: state.pitch ?? 0, bearing: state.bearing ?? 0 });
    if (drawn.current.lines !== lines) (map.getSource('lines') as maplibre.GeoJSONSource).setData(lineData(state.lines ?? []));
    if (drawn.current.countries !== countries) (map.getSource('countries') as maplibre.GeoJSONSource).setData(countryShapes(state.countries ?? {}) as never);
    drawn.current = { lines, countries };
    place(map, overlay.current, state);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      continueRender(handle);
    };
    map.once('idle', finish);
    map.triggerRepaint();
    return () => {
      map.off('idle', finish);
      finish();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, state.center[0], state.center[1], state.zoom, state.pitch, state.bearing, lines, countries, JSON.stringify(state.pins ?? []), state.vehicle?.at[0], state.vehicle?.at[1], JSON.stringify(state.others ?? [])]);

  return (
    <AbsoluteFill style={{ background: t.space }}>
      <div ref={box} style={{ position: 'absolute', width, height }} />
      <div ref={overlay} style={{ position: 'absolute', inset: 0 }}>
        {(state.pins ?? []).map((pin, index) => (
          <div key={index} data-pin={index} style={{ position: 'absolute', left: 0, top: 0, opacity: 0 }}>
            <div style={{ position: 'absolute', width: pin.size, height: pin.size, left: -pin.size / 2, top: -pin.size / 2, borderRadius: '50%', background: pin.color, border: `${pin.size * 0.18}px solid #fff`, boxSizing: 'border-box', boxShadow: '0 3px 10px rgba(0,0,0,.35)' }} />
            {pin.label ? (
              <div style={{ position: 'absolute', ...(pin.side === 'left' ? { right: pin.size * 0.9 } : { left: pin.size * 0.9 }), top: -u * 4.6, whiteSpace: 'nowrap', background: t.panel, color: t.ink, font: `600 ${u * 2.4}px ${t.body}`, padding: `${u * 0.6}px ${u * 1.4}px`, borderRadius: u * 0.8, boxShadow: '0 4px 14px rgba(0,0,0,.22)' }}>{pin.label}</div>
            ) : null}
          </div>
        ))}
        {vehiclesOf(state).map((vehicle, index) => (
          <div key={index} data-vehicle={index} style={{ position: 'absolute', left: 0, top: 0 }}>
            <Vehicle mode={vehicle.mode} size={vehicle.size} color={vehicle.color ?? t.accent} />
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', right: u * 1.2, bottom: u * 0.8, font: `400 ${u * 1.35}px ${t.body}`, color: t.label, background: t.halo, padding: `${u * 0.2}px ${u * 0.7}px`, borderRadius: u * 0.4 }}>{MAP_CREDIT}</div>
    </AbsoluteFill>
  );
}

/** Znaczniki i pojazd w pikselach ekranu dla ustawionej właśnie kamery. */
function place(map: maplibre.Map, root: HTMLDivElement | null, state: MapState) {
  if (root === null) return;
  for (const [index, pin] of (state.pins ?? []).entries()) {
    const element = root.querySelector<HTMLElement>(`[data-pin="${index}"]`);
    if (element === null) continue;
    const at = map.project(pin.at);
    element.style.transform = `translate(${at.x}px, ${at.y}px)`;
    // Punkt po drugiej stronie globusa wraca z `unproject` gdzie indziej: chowamy go.
    const back = map.unproject(at);
    element.style.opacity = Math.abs(back.lat - pin.at[1]) + Math.abs((((back.lng - pin.at[0]) % 360) + 540) % 360 - 180) < 1 ? '1' : '0';
  }
  for (const [index, vehicle] of vehiclesOf(state).entries()) {
    const element = root.querySelector<HTMLElement>(`[data-vehicle="${index}"]`);
    if (element === null) continue;
    const at = map.project(vehicle.at);
    const next = map.project(vehicle.next);
    const moved = Math.hypot(next.x - at.x, next.y - at.y) > 0.01;
    const angle = moved ? (Math.atan2(next.y - at.y, next.x - at.x) * 180) / Math.PI : Number(element.dataset.angle ?? 0);
    element.dataset.angle = String(angle);
    // Samolot widać z góry i obraca się z kursem; pojazdy z boku tylko odwracają się w lewo albo w prawo.
    element.style.transform = `translate(${at.x}px, ${at.y}px) ${vehicle.mode === 'flight' ? `rotate(${angle}deg)` : Math.abs(angle) > 90 ? 'scaleX(-1)' : ''}`;
  }
}
