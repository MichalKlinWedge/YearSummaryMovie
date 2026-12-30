import type { ThemeName } from '@film/core';
import type { StyleSpecification } from 'maplibre-gl';

export type Theme = {
  bg: string;
  bg2: string;
  ink: string;
  soft: string;
  accent: string;
  accent2: string;
  panel: string;
  land: string;
  water: string;
  green: string;
  road: string;
  border: string;
  label: string;
  halo: string;
  /** Tło za globusem. */
  space: string;
  relief: number;
  display: string;
  body: string;
};

const display = '"Source Serif 4 Variable", Georgia, serif';
const body = '"Inter Variable", system-ui, sans-serif';

export const THEME: Record<ThemeName, Theme> = {
  atlas: { bg: '#f3ead8', bg2: '#e4d3b4', ink: '#2c2620', soft: '#7b6c59', accent: '#c4512d', accent2: '#1f6f6b', panel: 'rgba(255,250,240,0.92)', land: '#f1e8d6', water: '#8fbcc0', green: '#cfd9b0', road: '#d9b98c', border: '#a38e70', label: '#4a3f33', halo: 'rgba(255,250,240,0.9)', space: 'radial-gradient(circle at 50% 45%, #fdf6e6 0%, #e9d9ba 70%, #d8c39c 100%)', relief: 0.55, display, body },
  noc: { bg: '#0d1424', bg2: '#1a2744', ink: '#f4efe2', soft: '#9fb0cf', accent: '#ffb347', accent2: '#5ec8e5', panel: 'rgba(16,25,45,0.88)', land: '#22304f', water: '#0f1930', green: '#26405a', road: '#465a86', border: '#6d82b0', label: '#d5def2', halo: 'rgba(13,20,36,0.9)', space: 'radial-gradient(circle at 50% 45%, #1c2b4d 0%, #0b1120 60%, #05070f 100%)', relief: 0.12, display, body },
  ocean: { bg: '#eaf5f7', bg2: '#bfe0e8', ink: '#0f3140', soft: '#54788a', accent: '#f26a4b', accent2: '#0b7fa3', panel: 'rgba(255,255,255,0.93)', land: '#f6f3e8', water: '#5fb3cc', green: '#cbe3c4', road: '#e8c9a4', border: '#7fa3ad', label: '#20485a', halo: 'rgba(255,255,255,0.9)', space: 'radial-gradient(circle at 50% 45%, #f3fbfd 0%, #a9d6e2 75%, #7fbfd1 100%)', relief: 0.4, display, body },
  retro: { bg: '#f7dfb5', bg2: '#eebb7a', ink: '#3a1f2b', soft: '#8b5a4b', accent: '#d8412f', accent2: '#2a7f79', panel: 'rgba(255,243,218,0.94)', land: '#f8e3bb', water: '#6db0a6', green: '#d6cf8e', road: '#df9a5b', border: '#a8664b', label: '#4a2a30', halo: 'rgba(255,243,218,0.9)', space: 'radial-gradient(circle at 50% 45%, #ffe9c0 0%, #f0b770 70%, #dd8752 100%)', relief: 0.35, display, body },
};

/** Styl mapy filmu: mało warstw (szybki render), kolory motywu, polskie nazwy. */
export function mapStyle(t: Theme, base: string, labels: boolean, textScale = 1): StyleSpecification {
  const name = ['coalesce', ['get', 'name:pl'], ['get', 'name:latin'], ['get', 'name']];
  const text = (size: unknown) => ({ 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': size, 'text-max-width': 8 });
  const paint = { 'text-color': t.label, 'text-halo-color': t.halo, 'text-halo-width': 1.8 };
  const layers = [
    { id: 'background', type: 'background', paint: { 'background-color': t.land } },
    { id: 'relief', type: 'raster', source: 'relief', maxzoom: 8, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 0, t.relief, 5, t.relief * 0.8, 8, 0], 'raster-saturation': -0.35, 'raster-fade-duration': 0 } },
    { id: 'green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['match', ['get', 'class'], ['wood', 'grass'], true, false], paint: { 'fill-color': t.green, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0, 8, 0.6] } },
    { id: 'town', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['==', ['get', 'class'], 'residential'], paint: { 'fill-color': t.border, 'fill-opacity': 0.18 } },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': t.water } },
    { id: 'river', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 7, paint: { 'line-color': t.water, 'line-width': 1.5 } },
    { id: 'road', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 6, filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], true, false], paint: { 'line-color': t.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.8, 12, 4] } },
    { id: 'border', type: 'line', source: 'omt', 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': t.border, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.8, 8, 2.4], 'line-opacity': 0.8 } },
    ...(labels
      ? [
          { id: 'city', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 4, filter: ['match', ['get', 'class'], ['city', 'town'], true, false], layout: { ...text(['interpolate', ['linear'], ['zoom'], 4, 15 * textScale, 10, 28 * textScale]), 'symbol-sort-key': ['get', 'rank'] }, paint: { ...paint, 'text-opacity': 0.85 } },
          { id: 'country', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 7, filter: ['==', ['get', 'class'], 'country'], layout: { ...text(['interpolate', ['linear'], ['zoom'], 1, 14 * textScale, 6, 30 * textScale]), 'text-transform': 'uppercase', 'text-letter-spacing': 0.12, 'symbol-sort-key': ['get', 'rank'] }, paint },
        ]
      : []),
  ];
  return {
    version: 8,
    projection: { type: 'globe' },
    sources: {
      omt: { type: 'vector', url: `${base}/planet` },
      relief: { type: 'raster', tiles: [`${base}/natural_earth/ne2sr/{z}/{x}/{y}.png`], tileSize: 256, maxzoom: 6 },
    },
    glyphs: `${base}/fonts/{fontstack}/{range}.pbf`,
    layers,
  } as unknown as StyleSpecification;
}
