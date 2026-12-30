import isoCountries from 'i18n-iso-countries';
import { feature } from 'topojson-client';
import atlas from 'world-atlas/countries-50m.json' with { type: 'json' };

type Shape = { type: 'Feature'; id?: string | number; properties: Record<string, unknown>; geometry: unknown };
let shapes: Map<string, Shape> | null = null;

/** Kształty krajów (Natural Earth) z kryciem na daną klatkę. */
export function countryShapes(shown: Record<string, number>) {
  if (shapes === null) {
    const all = feature(atlas as never, (atlas as unknown as { objects: { countries: never } }).objects.countries) as unknown as { features: Shape[] };
    shapes = new Map(all.features.flatMap((each) => (each.id === undefined ? [] : [[String(each.id).padStart(3, '0'), each] as const])));
  }
  const features = Object.entries(shown).flatMap(([code, opacity]) => {
    const shape = shapes!.get(isoCountries.alpha2ToNumeric(code) ?? '');
    return shape && opacity > 0 ? [{ ...shape, properties: { opacity } }] : [];
  });
  return { type: 'FeatureCollection' as const, features };
}

/** Środek największego kawałka kraju (Francja bez Gujany), do kadru mapy krajów. */
export function countryCenter(code: string): [number, number] | null {
  countryShapes({});
  const shape = shapes!.get(isoCountries.alpha2ToNumeric(code) ?? '');
  if (!shape) return null;
  const { type, coordinates } = shape.geometry as { type: string; coordinates: [number, number][][] | [number, number][][][] };
  const rings = type === 'Polygon' ? [(coordinates as [number, number][][])[0]!] : (coordinates as [number, number][][][]).map((polygon) => polygon[0]!);
  const largest = rings.reduce((best, ring) => (area(ring) > area(best) ? ring : best));
  return [largest.reduce((sum, point) => sum + point[0], 0) / largest.length, largest.reduce((sum, point) => sum + point[1], 0) / largest.length];
}

const area = (ring: readonly [number, number][]) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * y, 0));
