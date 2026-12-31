/** Geometria na kuli: odległości, łuk wielkiego koła i upraszczanie linii. */

/** [długość, szerokość] jak w GeoJSON. */
export type LngLat = [number, number];
export type Point = { lat: number; lng: number };

const R = 6371.0088;
const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (value: number) => (value * 180) / Math.PI;

export const EARTH_KM = 40_075;

export function distanceKm(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const ANGLE = String.raw`(\d{1,3}(?:[.,]\d+)?)\s*°?\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*['′’]\s*)?(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:["″”]|'')\s*)?([NSEW])`;
const SIDES = new RegExp(`^${ANGLE}[\\s,;]*${ANGLE}$`, 'i');
const DECIMAL = /^(-?\d{1,2}[.,]\d+)°?(?:\s*[,;]\s*|\s+)(-?\d{1,3}[.,]\d+)°?$/;

/** Współrzędne wklejone z mapy: `51.1079, 17.0385`, `51,1079 17,0385` albo `51°06'28.4"N 17°02'18.6"E`. */
export function readPoint(text: string): Point | null {
  const clean = text.trim().replace(/^\(|\)$/g, '').replaceAll('−', '-').trim();
  const number = (value: string | undefined) => Number((value ?? '0').replace(',', '.'));
  const inRange = (point: Point) => (Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 ? point : null);
  const plain = DECIMAL.exec(clean);
  if (plain) return inRange({ lat: number(plain[1]), lng: number(plain[2]) });
  const sides = SIDES.exec(clean);
  if (!sides) return null;
  const angle = (at: number) => {
    const side = sides[at + 3]!.toUpperCase();
    return { side, value: (number(sides[at]) + number(sides[at + 1]) / 60 + number(sides[at + 2]) / 3600) * (side === 'S' || side === 'W' ? -1 : 1) };
  };
  const both = [angle(1), angle(5)];
  const lat = both.find(({ side }) => side === 'N' || side === 'S');
  const lng = both.find(({ side }) => side === 'E' || side === 'W');
  return lat && lng ? inRange({ lat: lat.value, lng: lng.value }) : null;
}

/** Punkt na łuku wielkiego koła, `t` 0…1. */
export function alongArc(a: Point, b: Point, t: number): Point {
  const d = distanceKm(a, b) / R;
  if (d < 1e-9) return { lat: a.lat, lng: a.lng };
  const [la, lb, oa, ob] = [rad(a.lat), rad(b.lat), rad(a.lng), rad(b.lng)];
  const p = Math.sin((1 - t) * d) / Math.sin(d);
  const q = Math.sin(t * d) / Math.sin(d);
  const x = p * Math.cos(la) * Math.cos(oa) + q * Math.cos(lb) * Math.cos(ob);
  const y = p * Math.cos(la) * Math.sin(oa) + q * Math.cos(lb) * Math.sin(ob);
  const z = p * Math.sin(la) + q * Math.sin(lb);
  return { lat: deg(Math.atan2(z, Math.hypot(x, y))), lng: deg(Math.atan2(y, x)) };
}

/** Łuk jako linia; długości geograficzne są ciągłe także przez antypołudnik (wychodzą poza ±180). */
export function arcLine(a: Point, b: Point, steps = 96): LngLat[] {
  const line: LngLat[] = [];
  let last = a.lng;
  for (let i = 0; i <= steps; i += 1) {
    const point = alongArc(a, b, i / steps);
    let lng = point.lng;
    while (lng - last > 180) lng -= 360;
    while (lng - last < -180) lng += 360;
    last = lng;
    line.push([lng, point.lat]);
  }
  return line;
}

export function lineKm(line: readonly LngLat[]): number {
  let sum = 0;
  for (let i = 1; i < line.length; i += 1) sum += distanceKm(toPoint(line[i - 1]!), toPoint(line[i]!));
  return sum;
}

export const toPoint = (at: readonly number[]): Point => ({ lng: at[0]!, lat: at[1]! });

/** Początek linii do ułamka `t` jej długości oraz punkt, w którym się kończy. */
export function sliceLine(line: readonly LngLat[], t: number): { line: LngLat[]; at: LngLat; next: LngLat } {
  const first = line[0] ?? [0, 0];
  if (line.length < 2) return { line: [first, first], at: first, next: first };
  const goal = lineKm(line) * Math.min(Math.max(t, 0), 1);
  const out: LngLat[] = [first];
  let done = 0;
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const length = distanceKm(toPoint(a), toPoint(b));
    if (done + length >= goal && length > 0) {
      const k = (goal - done) / length;
      const at: LngLat = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      return { line: [...out, at], at, next: k < 0.98 ? b : (line[i + 1] ?? [2 * b[0] - a[0], 2 * b[1] - a[1]]) };
    }
    done += length;
    out.push(b);
  }
  // Meta: kierunek zostaje taki, jak na ostatnim odcinku.
  const at = line.at(-1)!;
  const before = line.at(-2)!;
  return { line: out, at, next: [2 * at[0] - before[0], 2 * at[1] - before[1]] };
}

export type Bounds = [number, number, number, number];

/** [zachód, południe, wschód, północ]; `null` bez punktów. */
export function boundsOf(points: readonly LngLat[]): Bounds | null {
  if (points.length === 0) return null;
  const box: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lng, lat] of points) {
    box[0] = Math.min(box[0], lng);
    box[1] = Math.min(box[1], lat);
    box[2] = Math.max(box[2], lng);
    box[3] = Math.max(box[3], lat);
  }
  return box;
}

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + rad(Math.min(Math.max(lat, -85), 85)) / 2));

/** Środek i zoom, przy których prostokąt mieści się w kadrze (kafle 512 px) z marginesem `pad` (ułamek kadru). */
export function fitCamera(box: Bounds, width: number, height: number, pad = 0.15, maxZoom = 12): { center: LngLat; zoom: number } {
  const spanX = Math.max((box[2] - box[0]) / 360, 1e-6);
  const [south, north] = [mercY(box[1]), mercY(box[3])];
  const spanY = Math.max((north - south) / (2 * Math.PI), 1e-6);
  const usable = 1 - 2 * pad;
  const zoom = Math.min(Math.log2((width * usable) / (512 * spanX)), Math.log2((height * usable) / (512 * spanY)), maxZoom);
  const lat = deg(2 * Math.atan(Math.exp((south + north) / 2)) - Math.PI / 2);
  return { center: [(box[0] + box[2]) / 2, lat], zoom: Math.max(zoom, 0.6) };
}

/** Douglas–Peucker w stopniach, bez rekurencji. */
export function simplifyLine<T extends readonly number[]>(points: readonly T[], maxPoints = 600): T[] {
  if (points.length <= maxPoints) return [...points];
  const weight = new Float64Array(points.length);
  weight[0] = weight[points.length - 1] = Infinity;
  const stack: [number, number, number][] = [[0, points.length - 1, Infinity]];
  while (stack.length > 0) {
    const [from, to, limit] = stack.pop()!;
    if (to - from < 2) continue;
    const [a, b] = [points[from]!, points[to]!];
    const [dx, dy] = [b[0]! - a[0]!, b[1]! - a[1]!];
    const length = Math.hypot(dx, dy);
    let [worst, index] = [-1, from + 1];
    for (let i = from + 1; i < to; i += 1) {
      const p = points[i]!;
      const off = length === 0 ? Math.hypot(p[0]! - a[0]!, p[1]! - a[1]!) : Math.abs(dy * (p[0]! - a[0]!) - dx * (p[1]! - a[1]!)) / length;
      if (off > worst) [worst, index] = [off, i];
    }
    weight[index] = Math.min(worst, limit);
    stack.push([from, index, weight[index]!], [index, to, weight[index]!]);
  }
  const kept = [...weight.keys()].sort((a, b) => weight[b]! - weight[a]!).slice(0, maxPoints).sort((a, b) => a - b);
  return kept.map((i) => points[i]!);
}
