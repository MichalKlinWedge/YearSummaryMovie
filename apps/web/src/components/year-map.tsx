'use client';

import 'maplibre-gl/dist/maplibre-gl.css';

import { boundsOf, type LngLat, MAP_BASE } from '@film/core';
import { mapStyle, THEME } from '@film/film/theme';
import * as maplibre from 'maplibre-gl';
import { useEffect, useRef } from 'react';

export type MapTrip = { id: string; title: string; at: LngLat | null; lines: LngLat[][] };

/** Mapa roku: przerywane trasy z domu i punkt każdego wyjazdu. `starts` to inne miejsca startu. */
export function YearMap({ home, trips, starts = [], className = 'h-80' }: { home: LngLat | null; trips: MapTrip[]; starts?: { title: string; at: LngLat }[]; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const data = JSON.stringify({ home, trips, starts });
  useEffect(() => {
    if (!box.current) return;
    const { home: start, trips: all, starts: others } = JSON.parse(data) as { home: LngLat | null; trips: MapTrip[]; starts: { title: string; at: LngLat }[] };
    maplibre.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);
    const bounds = boundsOf([...(start ? [start] : []), ...others.map((each) => each.at), ...all.flatMap((trip) => [...(trip.at ? [trip.at] : []), ...trip.lines.flat()])]);
    const map = new maplibre.Map({ container: box.current, style: mapStyle(THEME.atlas, MAP_BASE, true, 0.6), center: [15, 48], zoom: 3, attributionControl: { compact: true }, cooperativeGestures: true, ...(bounds ? { bounds: bounds as [number, number, number, number], fitBoundsOptions: { padding: 40, maxZoom: 9 } } : {}) });
    map.addControl(new maplibre.NavigationControl({ showCompass: false }));
    map.once('load', () => {
      map.addSource('trasy', { type: 'geojson', data: { type: 'FeatureCollection', features: all.flatMap((trip) => trip.lines.map((line) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: line } }))) } });
      map.addLayer({ id: 'trasy', type: 'line', source: 'trasy', paint: { 'line-color': THEME.atlas.accent, 'line-width': 2.5, 'line-opacity': 0.85 } });
    });
    for (const trip of all) if (trip.at) new maplibre.Marker({ color: THEME.atlas.accent, scale: 0.7 }).setLngLat(trip.at).setPopup(new maplibre.Popup({ closeButton: false }).setText(trip.title)).addTo(map);
    for (const each of others) new maplibre.Marker({ color: THEME.atlas.ink, scale: 0.55 }).setLngLat(each.at).setPopup(new maplibre.Popup({ closeButton: false }).setText(each.title)).addTo(map);
    if (start) new maplibre.Marker({ color: THEME.atlas.ink, scale: 0.7 }).setLngLat(start).addTo(map);
    return () => map.remove();
  }, [data]);
  return <div ref={box} className={`card overflow-hidden ${className}`} />;
}
