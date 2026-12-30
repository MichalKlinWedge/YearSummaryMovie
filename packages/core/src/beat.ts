import type { BeatCut, FilmImage, FilmView } from './film.ts';
import type { SceneParams } from './story.ts';
import { counted, formatNumber } from './text.ts';
import { mainStop, outboundLeg, pickPhotos, tripWeight, type YearData, yearStats } from './year.ts';

/** Short cięty do rytmu: haczyk z najlepszych zdjęć, potem najważniejsze wyjazdy, na końcu liczby roku. */

export const SHORT_LENGTHS = [15, 30, 45, 60] as const;
export const DEFAULT_BPM = 110;
const EFFECTS = ['punch', 'pan-left', 'zoom', 'pan-right', 'tilt'] as const;

export function beatView(data: YearData, params: SceneParams): Extract<FilmView, { type: 'beat' }> | null {
  const beat = 60_000 / (params.bpm ?? DEFAULT_BPM);
  const beats = Math.max(8, Math.floor(((params.lengthS ?? 30) * 1000) / beat));
  const cuts: BeatCut[] = [];
  let used = 0;
  let at = 0;
  const add = (cut: Omit<BeatCut, 'ms' | 'effect'> & Record<string, unknown>, length: number) => {
    // Cięcie od pierwszego taktu, a nie z sumy zaokrągleń: po minucie dalej trafia w rytm.
    const ms = Math.round((used + length) * beat) - at;
    cuts.push({ ...cut, ms, effect: EFFECTS[cuts.length % EFFECTS.length]! } as BeatCut);
    used += length;
    at += ms;
  };
  const photo = (each: FilmImage) => ({ kind: 'photo' as const, image: { id: each.id, url: each.url, width: each.width, height: each.height } });
  const everything = data.trips.flatMap((trip) => trip.photos);
  if (everything.length === 0) return null;
  const finale = 6;
  const seen = new Set<string>();
  const hook = [...everything].sort((a, b) => b.score - a.score).slice(0, Math.min(4, Math.floor(beats / 8)));
  for (const each of hook) {
    seen.add(each.id);
    add(photo(each), 1);
  }
  add({ kind: 'text', heading: String(data.year), sub: params.captions?.hook ?? data.title }, 2);

  const left = beats - used - finale;
  // Wyjazd potrzebuje co najmniej 6 taktów: podpis z mapą i kilka zdjęć.
  const shown = [...data.trips].filter((trip) => trip.photos.length > 0).sort((a, b) => tripWeight(b, data.home) - tripWeight(a, data.home)).slice(0, Math.max(1, Math.floor(left / 6))).sort((a, b) => a.start.localeCompare(b.start));
  shown.forEach((trip, index) => {
    const share = Math.floor(((index + 1) * left) / shown.length) - Math.floor((index * left) / shown.length);
    const caption = params.captions?.[trip.id] ?? trip.title;
    const leg = outboundLeg(trip);
    const map = leg !== undefined && share >= 8;
    if (map) add({ kind: 'map', from: leg.from, to: mainStop(trip, data.home), mode: leg.mode, caption }, 3);
    const room = share - (map ? 3 : 0);
    const fresh = trip.photos.filter((each) => !seen.has(each.id));
    const photos = pickPhotos(fresh.length > 0 ? fresh : trip.photos, room);
    photos.forEach((each, i) => add({ ...photo(each), ...(i < 2 && !map ? { caption } : {}) }, Math.floor(((i + 1) * room) / photos.length) - Math.floor((i * room) / photos.length)));
  });
  const stats = yearStats(data);
  add({ kind: 'text', heading: counted(stats.daysAway, 'dzień', 'dni', 'dni'), sub: 'poza domem' }, 2);
  add({ kind: 'text', heading: `${formatNumber(stats.km)} km`, sub: params.captions?.end ?? 'w drodze' }, Math.max(2, beats - used));
  return { type: 'beat', cuts };
}

/**
 * Tempo muzyki (mono, `rate` próbek na sekundę): obwiednia narastania energii co ok. 12 ms i autokorelacja w zakresie
 * 70–180 BPM z lekką preferencją okolic 120. `offsetS` to pierwszy takt. `null`, gdy rytmu nie słychać.
 */
export function estimateBeat(samples: Float32Array, rate: number): { bpm: number; offsetS: number } | null {
  const hop = Math.max(1, Math.round(rate / 86));
  const frames = Math.floor(samples.length / hop);
  if (frames < 200) return null;
  const energy = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame += 1) {
    let sum = 0;
    for (let at = frame * hop; at < (frame + 1) * hop; at += 1) sum += samples[at]! * samples[at]!;
    energy[frame] = Math.sqrt(sum / hop);
  }
  const onset = new Float32Array(frames);
  for (let frame = 1; frame < frames; frame += 1) onset[frame] = Math.max(0, energy[frame]! - energy[frame - 1]!);
  const mean = onset.reduce((sum, value) => sum + value, 0) / frames;
  if (mean === 0) return null;
  for (let frame = 0; frame < frames; frame += 1) onset[frame] = Math.max(0, onset[frame]! - mean);

  const framesPerS = rate / hop;
  const lagOf = (bpm: number) => (60 * framesPerS) / bpm;
  const [minLag, maxLag] = [Math.floor(lagOf(180)), Math.ceil(lagOf(70))];
  const corr = new Float32Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag + 1; lag += 1) {
    let sum = 0;
    for (let frame = 0; frame + lag < frames; frame += 1) sum += onset[frame]! * onset[frame + lag]!;
    corr[lag] = sum / (frames - lag);
  }
  let best = -1;
  let bestScore = 0;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    const bpm = (60 * framesPerS) / lag;
    // Lekka preferencja okolic 120 BPM (połowa i podwójne tempo dają podobną autokorelację).
    const weight = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    const score = corr[lag]! * weight;
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  if (best === -1 || bestScore <= 0) return null;
  // Lag ułamkowy z paraboli przez sąsiadów.
  const [a, b, c] = [corr[best - 1] ?? 0, corr[best]!, corr[best + 1] ?? 0];
  const bend = a - 2 * b + c;
  const rough = best + (bend === 0 ? 0 : Math.min(Math.max((0.5 * (a - c)) / bend, -0.5), 0.5));
  // Ten sam rytm osiem taktów dalej: błąd okresu dzieli się przez osiem, więc cięcia nie rozjeżdżają się z muzyką.
  let far = Math.round(rough * 8);
  let farScore = 0;
  for (let at = Math.round(rough * 8) - 4; at <= Math.round(rough * 8) + 4 && at < frames / 2; at += 1) {
    let sum = 0;
    for (let frame = 0; frame + at < frames; frame += 1) sum += onset[frame]! * onset[frame + at]!;
    if (sum / (frames - at) > farScore) [far, farScore] = [at, sum / (frames - at)];
  }
  const lag = farScore > 0 ? far / 8 : rough;
  const bpm = Math.round(((60 * framesPerS) / lag) * 10) / 10;

  // Faza: przesunięcie, przy którym takty trafiają w najsilniejsze uderzenia — z pierwszych 8 s, bo short zaczyna się
  // na początku kawałka, a niedokładne tempo dalej rozjeżdża fazę.
  const phaseFrames = Math.min(frames, Math.round(8 * framesPerS));
  let phase = 0;
  let phaseScore = -1;
  for (let offset = 0; offset < Math.ceil(lag); offset += 1) {
    let sum = 0;
    for (let at = offset; at < phaseFrames; at += lag) sum += onset[Math.round(at)] ?? 0;
    if (sum > phaseScore) {
      phaseScore = sum;
      phase = offset;
    }
  }
  return { bpm, offsetS: Math.round((phase / framesPerS) * 1000) / 1000 };
}
