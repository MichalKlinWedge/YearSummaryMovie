/**
 * Zmyślone zdjęcia do prób: krajobrazy z EXIF (data, strefa, GPS) z sześciu wyjazdów i kilka z domu.
 * `node scripts/demo-photos.ts <katalog>`
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

type Trip = { name: string; lat: number; lng: number; from: string; days: number; perDay: number; offset: string; sky: [string, string]; land: string[]; shape: 'gory' | 'morze' | 'miasto' };
const TRIPS: Trip[] = [
  { name: 'dom', lat: 51.108, lng: 17.04, from: '2026-04-27', days: 1, perDay: 2, offset: '+02:00', sky: ['#9fc5e8', '#e8f1f8'], land: ['#7a8b6f', '#59684f'], shape: 'miasto' },
  { name: 'marrakesz', lat: 31.63, lng: -7.99, from: '2026-04-28', days: 5, perDay: 5, offset: '+01:00', sky: ['#e8935a', '#f8d9a8'], land: ['#c05f3a', '#8f3f2a', '#5f2a20'], shape: 'miasto' },
  { name: 'essaouira', lat: 31.51, lng: -9.77, from: '2026-05-03', days: 3, perDay: 4, offset: '+01:00', sky: ['#5aa9d6', '#d7eef8'], land: ['#2f7f9f', '#d9b98a'], shape: 'morze' },
  { name: 'dom2', lat: 51.109, lng: 17.03, from: '2026-05-07', days: 1, perDay: 2, offset: '+02:00', sky: ['#9fc5e8', '#e8f1f8'], land: ['#7a8b6f', '#59684f'], shape: 'miasto' },
  { name: 'szczyrk', lat: 49.72, lng: 19.03, from: '2026-01-17', days: 4, perDay: 3, offset: '+01:00', sky: ['#a9c3dc', '#eef4fa'], land: ['#f4f7fb', '#c9d8e6', '#8fa8bf'], shape: 'gory' },
  { name: 'praga', lat: 50.087, lng: 14.42, from: '2026-06-04', days: 3, perDay: 4, offset: '+02:00', sky: ['#f2b26b', '#fbe6c5'], land: ['#a8553a', '#6d3a2c'], shape: 'miasto' },
  { name: 'hel', lat: 54.61, lng: 18.8, from: '2026-07-10', days: 7, perDay: 3, offset: '+02:00', sky: ['#4f9fd8', '#cfe8f7'], land: ['#2a6f97', '#e6cf9f'], shape: 'morze' },
  { name: 'zakopane', lat: 49.27, lng: 19.98, from: '2026-09-11', days: 3, perDay: 5, offset: '+02:00', sky: ['#7fb2d9', '#f3e3c9'], land: ['#6f8296', '#4d6a55', '#2f4a3a'], shape: 'gory' },
  { name: 'barcelona', lat: 41.39, lng: 2.17, from: '2026-10-22', days: 5, perDay: 4, offset: '+02:00', sky: ['#f08a6c', '#ffd9b0'], land: ['#b06a4a', '#7a4436', '#46708f'], shape: 'miasto' },
];

let state = 7;
const random = () => ((state = (state * 48271) % 2147483647) / 2147483647);

function picture(trip: Trip, w: number, h: number): string {
  const sun = { x: w * (0.15 + random() * 0.7), y: h * (0.15 + random() * 0.25), r: h * (0.05 + random() * 0.05) };
  const layers = trip.land.map((color, i) => {
    const base = h * (0.52 + (i * 0.36) / trip.land.length);
    if (trip.shape === 'miasto') {
      let d = `M0,${h} L0,${base}`;
      for (let x = 0; x < w; ) {
        const [width, top] = [w * (0.03 + random() * 0.07), base - h * random() * 0.24];
        d += ` L${x},${top} L${x + width / 2},${top - (random() > 0.6 ? h * 0.05 : 0)} L${x + width},${top}`;
        x += width;
      }
      return `<path d="${d} L${w},${h}Z" fill="${color}"/>`;
    }
    const jag = trip.shape === 'gory' ? 0.24 : 0.018;
    const points = Array.from({ length: trip.shape === 'gory' ? 11 : 30 }, (_, k) => `${(k * w) / (trip.shape === 'gory' ? 10 : 29)},${base - h * random() * jag}`);
    return `<path d="M0,${h} L${points.join(' L')} L${w},${h}Z" fill="${color}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${trip.sky[0]}"/><stop offset=".7" stop-color="${trip.sky[1]}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${sun.x}" cy="${sun.y}" r="${sun.r}" fill="#fff6d8"/>${layers.join('')}</svg>`;
}

const dms = (value: number) => {
  const all = Math.abs(value);
  const [d, m] = [Math.floor(all), Math.floor((all % 1) * 60)];
  return `${d}/1 ${m}/1 ${Math.round((all * 60 - d * 60 - m) * 6000)}/100`;
};

export async function demoPhotos(out: string): Promise<string[]> {
  await mkdir(out, { recursive: true });
  const files: string[] = [];
  for (const trip of TRIPS) {
    for (let day = 0; day < trip.days; day += 1) {
      for (let i = 0; i < trip.perDay; i += 1) {
        const date = new Date(Date.parse(trip.from) + day * 86_400_000).toISOString().slice(0, 10).replaceAll('-', ':');
        const time = `${date} ${String(trip.name === 'dom' ? 19 : trip.name === 'dom2' ? 20 : 9 + i * 2).padStart(2, '0')}:${String(Math.floor(random() * 60)).padStart(2, '0')}:10`;
        const [w, h] = random() > 0.22 ? [2400, 1600] : [1500, 2000];
        const [lat, lng] = [trip.lat + (random() - 0.5) * 0.02, trip.lng + (random() - 0.5) * 0.02];
        const file = path.join(out, `${trip.name}-${day + 1}-${i + 1}.jpg`);
        const noise = { create: { width: w, height: h, channels: 3 as const, background: '#808080', noise: { type: 'gaussian' as const, mean: 128, sigma: 18 } } };
        await sharp(Buffer.from(picture(trip, w, h))).composite([{ input: await sharp(noise).png().toBuffer(), blend: 'soft-light' }]).jpeg({ quality: 82 })
          .withExif({ IFD0: { Make: 'Demo', Model: 'Film roku' }, IFD2: { DateTimeOriginal: time, OffsetTimeOriginal: trip.offset }, IFD3: { GPSLatitudeRef: lat < 0 ? 'S' : 'N', GPSLatitude: dms(lat), GPSLongitudeRef: lng < 0 ? 'W' : 'E', GPSLongitude: dms(lng) } }).toFile(file);
        files.push(file);
      }
    }
  }
  return files;
}

if (import.meta.main && process.argv[2]) console.log((await demoPhotos(path.resolve(process.argv[2]))).length, 'zdjęć');
