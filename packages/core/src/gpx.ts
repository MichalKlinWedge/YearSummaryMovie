import { distanceKm, type LngLat, lineKm, simplifyLine, toPoint } from './geo.ts';

/** Ślad GPX: linia do filmu, długość, podejścia i zarys profilu. Bez parsera XML, bo GPX to proste znaczniki. */
export type GpxTrack = { name: string | null; line: LngLat[]; km: number; ascentM: number | null; profile: { km: number; ele: number }[] | null; date: string | null };

const attribute = (attrs: string, name: string) => Number(new RegExp(`\\b${name}\\s*=\\s*["']([-+\\d.eE]+)["']`).exec(attrs)?.[1] ?? NaN);

export function readGpx(xml: string): GpxTrack {
  const read = (tag: string) => [...xml.matchAll(new RegExp(`<${tag}\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/${tag}>)`, 'g'))].flatMap((match) => {
    const [lat, lng] = [attribute(match[1] ?? '', 'lat'), attribute(match[1] ?? '', 'lon')];
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return [];
    const ele = Number(/<ele>\s*([-+\d.eE]+)\s*<\/ele>/.exec(match[2] ?? '')?.[1] ?? NaN);
    return [{ at: [lng, lat] as LngLat, ele }];
  });
  const track = read('trkpt');
  const points = track.length > 1 ? track : read('rtept');
  if (points.length < 2) throw new Error('W pliku nie ma śladu (punktów trkpt ani rtept).');
  const name = /<(?:trk|rte)\b[^>]*>[\s\S]*?<name>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/name>/.exec(xml)?.[1]?.trim() ?? null;
  const line = points.map((point) => point.at);
  const tall = points.filter((point) => Number.isFinite(point.ele)).length >= points.length * 0.8;
  return {
    name: name && name.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'),
    line: simplifyLine(line).map(([lng, lat]) => [Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]),
    km: Math.round(lineKm(line) * 10) / 10,
    ascentM: tall ? climb(points.map((point) => point.ele).filter(Number.isFinite)) : null,
    profile: tall ? sketch(points) : null,
    date: /<time>\s*(\d{4}-\d{2}-\d{2})/.exec(xml.slice(Math.max(xml.search(/<(trkpt|rtept)\b/), 0)))?.[1] ?? null,
  };
}

/** Podejścia po punktach zwrotnych: wahania poniżej `threshold` metrów to szum GPS. */
function climb(heights: readonly number[], threshold = 5): number {
  let [low, high, total] = [heights[0]!, heights[0]!, 0];
  for (const height of heights) {
    if (height > high) high = height;
    else if (high - height >= threshold) {
      if (high - low >= threshold) total += high - low;
      low = high = height;
    }
    if (height < low) low = high = height;
  }
  return Math.round(total + (high - low >= threshold ? high - low : 0));
}

function sketch(points: readonly { at: LngLat; ele: number }[], steps = 80): { km: number; ele: number }[] {
  let km = 0;
  const all = points.map((point, i) => {
    if (i > 0) km += distanceKm(toPoint(points[i - 1]!.at), toPoint(point.at));
    return { km, ele: point.ele };
  }).filter((point) => Number.isFinite(point.ele));
  const out: { km: number; ele: number }[] = [];
  let at = 0;
  for (let i = 0; i < steps; i += 1) {
    const goal = (km * i) / (steps - 1);
    while (at < all.length - 1 && all[at + 1]!.km <= goal) at += 1;
    out.push({ km: Math.round(goal * 100) / 100, ele: Math.round(all[at]!.ele) });
  }
  return out;
}
