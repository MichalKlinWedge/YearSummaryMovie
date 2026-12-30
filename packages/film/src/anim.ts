import { Easing, interpolate } from 'remotion';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Postęp 0…1 między klatkami `from` i `to`, z łagodnym początkiem i końcem. */
export const ease = (frame: number, from: number, to: number) => interpolate(frame, [from, Math.max(to, from + 1)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
/** Postęp, który szybko rusza i miękko staje (wejścia elementów). */
export const enter = (frame: number, from: number, length = 18) => interpolate(frame, [from, from + length], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
/** Wejście z lekkim „odbiciem”. */
export const pop = (frame: number, from: number, length = 20) => interpolate(frame, [from, from + length], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });
export const linear = (frame: number, from: number, to: number) => interpolate(frame, [from, Math.max(to, from + 1)], [0, 1], clamp);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Stała „losowość” z tekstu: ta sama scena zawsze wygląda tak samo. */
export function noise(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
}

/** Odmiana przez liczbę z miejscami dziesiętnymi: „12 480”. */
export const number = (value: number, decimals = 0) => value.toLocaleString('pl-PL', { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: true });
