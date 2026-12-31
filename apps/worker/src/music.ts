/** Podkład komponowany z kodu: bez pobierania, bez opłat i bez cudzych praw. Koniec przechodzi w początek, więc zapętla się bez szwu. */

export const MUSIC_RATE = 44_100;
export const MOODS = ['spokoj', 'usmiech', 'droga', 'rytm'] as const;
export type Mood = (typeof MOODS)[number];

type Style = { label: string; bpm: number; roots: number[]; minor: boolean; /** Stopnie akordów, po jednym na takt. */ chords: number[][]; /** Uderzenia w takcie, w ósemkach. */ arp: number[]; pad: number; pluck: number; ring: number; kick: number[]; clap: number[]; shaker: number; /** Bębny od pierwszego taktu. */ drumsFirst: boolean };
export const STYLE: Record<Mood, Style> = {
  spokoj: { label: 'spokojny', bpm: 84, roots: [48, 50, 53], minor: false, chords: [[0, 4, 5, 3], [3, 4, 2, 5], [0, 2, 3, 4]], arp: [0, 1, 2, 3, 4, 3, 2, 1], pad: 0.5, pluck: 0.34, ring: 1.6, kick: [0], clap: [], shaker: 0.05, drumsFirst: false },
  usmiech: { label: 'pogodny', bpm: 112, roots: [48, 50, 55], minor: false, chords: [[0, 3, 0, 4], [0, 5, 3, 4], [3, 0, 4, 0]], arp: [0, 2, 4, 2, 3, 2, 4, 2], pad: 0.22, pluck: 0.42, ring: 0.5, kick: [0, 4], clap: [2, 6], shaker: 0.09, drumsFirst: false },
  droga: { label: 'w drodze', bpm: 100, roots: [45, 47, 50], minor: true, chords: [[0, 5, 2, 6], [0, 3, 5, 6], [5, 6, 0, 0]], arp: [0, 0, 2, 0, 3, 0, 2, 4], pad: 0.4, pluck: 0.34, ring: 0.7, kick: [0, 4], clap: [], shaker: 0.08, drumsFirst: false },
  rytm: { label: 'taneczny', bpm: 116, roots: [45, 48, 50], minor: true, chords: [[0, 5, 2, 6], [5, 6, 0, 2], [0, 2, 5, 6]], arp: [0, 2, 3, 2, 4, 2, 3, 2], pad: 0.26, pluck: 0.34, ring: 0.45, kick: [0, 2, 4, 6], clap: [2, 6], shaker: 0.1, drumsFirst: true },
};
const BARS = 48;
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** Losowość z ziarna: to samo ziarno daje ten sam utwór. */
function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Dźwięk z kilku składowych; `shape` to głośność w czasie (s). */
function tone(midi: number, seconds: number, partials: readonly [ratio: number, gain: number, decay: number][], shape: (t: number) => number): Float32Array {
  const out = new Float32Array(Math.round(seconds * MUSIC_RATE));
  const pitch = 440 * 2 ** ((midi - 69) / 12);
  for (const [ratio, gain, decay] of partials) {
    const step = (2 * Math.PI * pitch * ratio) / MUSIC_RATE;
    if (step > 2.4) continue;
    const fade = Math.exp(-decay / MUSIC_RATE);
    let level = gain;
    for (let i = 0; i < out.length; i += 1) {
      out[i]! += Math.sin(step * i) * level;
      level *= fade;
    }
  }
  for (let i = 0; i < out.length; i += 1) out[i]! *= shape(i / MUSIC_RATE);
  return out;
}

export function composeMusic(mood: Mood, seed: number): { left: Float32Array; right: Float32Array; bpm: number } {
  const style = STYLE[mood];
  const roll = dice(seed);
  const choose = <T,>(list: readonly T[]): T => list[Math.floor(roll() * list.length)]!;
  const eighth = (30 / style.bpm) * MUSIC_RATE;
  const bar = eighth * 8;
  const length = Math.round(BARS * bar);
  // `dry` idzie wprost, `wet` przez pogłos.
  const [left, right, wet] = [new Float32Array(length), new Float32Array(length), new Float32Array(length)];
  const put = (sound: Float32Array, at: number, gain: number, pan = 0, room = 0) => {
    const [l, r] = [gain * Math.sqrt((1 - pan) / 2), gain * Math.sqrt((1 + pan) / 2)];
    let to = Math.round(at) % length;
    for (let i = 0; i < sound.length; i += 1) {
      const value = sound[i]!;
      left[to]! += value * l;
      right[to]! += value * r;
      wet[to]! += value * gain * room;
      to += 1;
      if (to === length) to = 0;
    }
  };
  const cache = new Map<string, Float32Array>();
  const sound = (key: string, make: () => Float32Array) => {
    if (!cache.has(key)) cache.set(key, make());
    return cache.get(key)!;
  };

  const barS = bar / MUSIC_RATE;
  const pluck = (midi: number) => sound(`p${midi}`, () => tone(midi, style.ring * 2.5, [[1, 1, 2.2 / style.ring], [2, 0.42, 4 / style.ring], [3, 0.2, 7 / style.ring], [4.01, 0.1, 12 / style.ring]], (t) => Math.min(1, t / 0.004) * Math.min(1, (style.ring * 2.5 - t) / 0.05)));
  const bell = (midi: number) => sound(`b${midi}`, () => tone(midi, 2.4, [[1, 1, 1.8], [2, 0.18, 3], [3, 0.1, 6]], (t) => Math.min(1, t / 0.012) * Math.min(1, (2.4 - t) / 0.1)));
  // Dwa lekko rozstrojone głosy; wejście i zejście zachodzą na sąsiednie takty.
  const pad = (midi: number) => sound(`s${midi}`, () => tone(midi, barS * 1.35, [[0.9975, 0.5, 0], [1.0025, 0.5, 0], [2.003, 0.2, 0], [2.996, 0.09, 0], [4.004, 0.04, 0]], (t) => Math.sin(Math.min(1, t / (barS * 0.35)) * (Math.PI / 2)) ** 2 * Math.sin(Math.min(1, (barS * 1.35 - t) / (barS * 0.35)) * (Math.PI / 2)) ** 2));
  const bass = (midi: number, beats: number) => sound(`d${midi}:${beats}`, () => {
    const seconds = (beats * 60) / style.bpm;
    return tone(midi, seconds, [[1, 1, 0.8], [2, 0.35, 2.5], [3, 0.12, 5]], (t) => Math.min(1, t / 0.01) * Math.min(1, (seconds - t) / 0.06));
  });
  const kick = Float32Array.from({ length: Math.round(0.32 * MUSIC_RATE) }, (_, i) => {
    const t = i / MUSIC_RATE;
    return Math.sin(2 * Math.PI * (48 * t + 3.2 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 11) * Math.min(1, t / 0.001);
  });
  const hiss = (seconds: number, decay: number, bright: number) => {
    let last = 0;
    return Float32Array.from({ length: Math.round(seconds * MUSIC_RATE) }, (_, i) => {
      const noise = roll() * 2 - 1;
      const high = noise - last;
      last += (noise - last) * bright;
      return high * Math.exp((-i / MUSIC_RATE) * decay) * Math.min(1, i / 60);
    });
  };
  const [shaker, clap] = [hiss(0.09, 55, 0.7), hiss(0.22, 24, 0.35)];

  const root = choose(style.roots);
  const scale = style.minor ? MINOR : MAJOR;
  const note = (degree: number) => root + scale[((degree % 7) + 7) % 7]! + 12 * Math.floor(degree / 7);
  /** Najbliżej środka klawiatury, żeby akordy nie skakały. */
  const near = (midi: number, center: number) => midi + 12 * Math.round((center - midi) / 12);
  const [first, second] = [choose(style.chords), choose(style.chords)];
  // Motyw: dwa takty, stopnie względem akordu; `null` to pauza.
  const motif = () => Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? roll() < 0.85 : i % 2 === 0 ? roll() < 0.5 : roll() < 0.12) ? choose(i % 4 === 0 ? [0, 2, 4] : [0, 1, 2, 4, 5]) : null);
  const [verse, chorus] = [motif(), motif()];

  for (let at = 0; at < BARS; at += 1) {
    // Sześć części po osiem taktów: wstęp, motyw, pełny skład, oddech, motyw, pełny skład.
    const part = Math.floor(at / 8);
    const full = part === 2 || part === 5;
    const calm = part === 0 || part === 3;
    const degree = (part % 3 === 2 ? second : first)[at % 4]!;
    const start = at * bar;
    const chord = [0, 2, 4].map((step) => near(note(degree + step), 62)).sort((a, b) => a - b);
    chord.forEach((midi, i) => put(pad(midi), start, style.pad * 0.3, (i - 1) * 0.5, 0.35));

    const ladder = [...chord, chord[0]! + 12, chord[1]! + 12];
    style.arp.forEach((step, i) => {
      if (calm && !style.drumsFirst && i % 2 === 1 && at % 8 < 4) return;
      put(pluck(ladder[step]!), start + i * eighth, style.pluck * (i % 4 === 0 ? 0.62 : 0.42 + roll() * 0.08), i % 2 === 0 ? -0.35 : 0.35, 0.3);
    });

    const low = near(note(degree), 40);
    if (!calm || style.drumsFirst) for (const [on, beats] of style.kick.length > 1 ? [[0, 1.5], [3, 0.5], [4, 2]] as const : [[0, 4]] as const) put(bass(low, beats), start + on * eighth, 0.4);
    else if (at % 8 >= 4) put(bass(low, 4), start, 0.3);

    const line = part === 1 || part === 4 ? verse : full ? chorus : null;
    if (line) line.slice((at % 2) * 8, (at % 2) * 8 + 8).forEach((step, i) => {
      if (step !== null) put(bell(near(note(degree), 74) + (note(degree + step) - note(degree))), start + i * eighth, full ? 0.26 : 0.21, 0.12, 0.55);
    });

    const drums = style.drumsFirst ? part !== 3 || at % 8 >= 4 : !calm;
    if (drums) {
      for (const on of style.kick) put(kick, start + on * eighth, on === 0 ? 0.62 : 0.52);
      if (style.drumsFirst || full) for (const on of style.clap) put(clap, start + on * eighth, 0.2, 0, 0.25);
      for (let i = 0; i < 8; i += 1) put(shaker, start + i * eighth, style.shaker * (i % 2 === 1 ? 1.5 : 0.8), 0.25);
    }
  }

  room(wet, left, right);
  // Równa głośność każdego utworu i miękkie ograniczenie szczytów.
  let sum = 0;
  for (let i = 0; i < length; i += 1) sum += left[i]! ** 2 + right[i]! ** 2;
  const gain = 0.16 / Math.sqrt(sum / (2 * length));
  for (const side of [left, right]) for (let i = 0; i < length; i += 1) side[i] = Math.tanh(side[i]! * gain);
  return { left, right, bpm: style.bpm };
}

/** Pogłos: osiem linii ze sprzężeniem, po cztery na kanał. Rozbieg na końcówce sprawia, że ogon wchodzi w początek pętli. */
function room(from: Float32Array, left: Float32Array, right: Float32Array): void {
  const warm = Math.min(from.length, 3 * MUSIC_RATE);
  for (const [side, delays] of [[left, [1557, 1617, 1491, 1422]], [right, [1580, 1640, 1514, 1445]]] as const) for (const size of delays) {
    const line = new Float32Array(size);
    let [at, soft] = [0, 0];
    for (let i = -warm; i < from.length; i += 1) {
      const out = line[at]!;
      soft += (out - soft) * 0.6;
      line[at] = from[i < 0 ? from.length + i : i]! + soft * 0.84;
      at = at + 1 === size ? 0 : at + 1;
      if (i >= 0) side[i]! += out * 0.13;
    }
  }
}

/** Surowe próbki 16 bitów, na przemian lewy i prawy kanał. */
export function asPcm(left: Float32Array, right: Float32Array): Buffer {
  const out = new Int16Array(left.length * 2);
  for (let i = 0; i < left.length; i += 1) {
    out[2 * i] = Math.round(left[i]! * 32_000);
    out[2 * i + 1] = Math.round(right[i]! * 32_000);
  }
  return Buffer.from(out.buffer);
}
