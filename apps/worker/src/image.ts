import sharp, { type Sharp } from 'sharp';

/** Odcisk 64-bitowy: porównanie jasności sąsiednich pól. Podobne kadry różnią się na kilku bitach. */
export async function dhash(image: Sharp): Promise<string> {
  const pixels = await image.clone().grayscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = 0n;
  for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) bits = (bits << 1n) | (pixels[y * 9 + x]! > pixels[y * 9 + x + 1]! ? 1n : 0n);
  return bits.toString(16).padStart(16, '0');
}
export function hashDistance(a: string, b: string): number {
  let diff = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  for (; diff > 0n; diff >>= 1n) count += Number(diff & 1n);
  return count;
}

/**
 * Ostrość: najsilniejsze krawędzie w kadrze (wysoki percentyl laplasjanu), nie średnia. Dzięki temu spokojne niebo
 * z ostrym horyzontem nie wygląda na poruszone.
 */
export async function sharpnessOf(image: Sharp): Promise<number> {
  const { data, info } = await image.clone().grayscale().resize(640, 640, { fit: 'inside' }).raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const counts = new Uint32Array(1025);
  for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
    const at = y * width + x;
    counts[Math.min(1024, Math.abs(4 * data[at]! - data[at - 1]! - data[at + 1]! - data[at - width]! - data[at + width]!))]! += 1;
  }
  let rest = Math.ceil((width - 2) * (height - 2) * 0.005);
  for (let value = 1024; value > 0; value -= 1) if ((rest -= counts[value]!) <= 0) return value;
  return 0;
}
/** Poniżej tej wartości zdjęcie jest wyraźnie nieostre (sprawdzone testem na rozmytych kadrach). */
export const BLURRY = 14;

export const FILM_SIZE = 2400;
export const THUMB_SIZE = 480;
export const open = (input: string | Buffer) => sharp(input, { failOn: 'none', limitInputPixels: 300_000_000 }).rotate();
