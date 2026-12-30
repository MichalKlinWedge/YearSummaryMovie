import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

/**
 * Lokalny serwer dla Chromium w renderze: pliki z `data/` pod `/data/…` i kafle mapy pod `/map/…` z pamięcią na dysku.
 * Dzięki pamięci ponowny render nie pyta OpenFreeMap o te same kafle. Słucha tylko na 127.0.0.1.
 */

const UPSTREAM = 'https://tiles.openfreemap.org';
const PLANET_TTL_MS = 7 * 86_400_000;
const TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg' };

export type AssetServer = { base: string; mapBase: string; close: () => void };

export async function startAssets(dataDir: string): Promise<AssetServer> {
  const cache = path.join(dataDir, 'cache', 'map');
  await mkdir(cache, { recursive: true });
  const pending = new Map<string, Promise<Buffer | null>>();

  async function mapFile(target: string, origin: string): Promise<Buffer | null> {
    const file = path.join(cache, createHash('sha1').update(target).digest('hex'));
    const planet = target === '/planet';
    const known = await stat(file).catch(() => null);
    if (known && (!planet || Date.now() - known.mtimeMs < PLANET_TTL_MS)) return planet ? rewrite(await readFile(file), origin) : readFile(file);
    const running = pending.get(target) ?? (async () => {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const response = await fetch(UPSTREAM + target, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
        if (response?.ok || response?.status === 204) {
          const body = Buffer.from(await response.arrayBuffer());
          await writeFile(`${file}.${process.pid}.tmp`, body);
          await rename(`${file}.${process.pid}.tmp`, file);
          return body;
        }
        if (response?.status === 404) return null;
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
      }
      // Stary spis kafli jest lepszy niż mapa bez kafli.
      return known ? readFile(file) : null;
    })().finally(() => pending.delete(target));
    pending.set(target, running);
    const body = await running;
    return body && planet ? rewrite(body, origin) : body;
  }

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      response.setHeader('Access-Control-Allow-Origin', '*');
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/map`;
      if (url.pathname.startsWith('/map/')) {
        const body = await mapFile(url.pathname.slice(4), origin);
        if (body === null) return void response.writeHead(404).end();
        if (body.length === 0) return void response.writeHead(204).end();
        response.setHeader('Content-Type', url.pathname.endsWith('.png') ? 'image/png' : url.pathname.endsWith('/planet') ? 'application/json' : 'application/x-protobuf');
        return void response.end(body);
      }
      if (url.pathname.startsWith('/data/')) return await sendFile(path.join(dataDir, decodeURIComponent(url.pathname.slice(6))), dataDir, request.headers.range, response);
      response.writeHead(404).end();
    } catch (error) {
      console.error('Serwer plików:', error);
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base: `${base}/data`, mapBase: `${base}/map`, close: () => server.close() };
}

const rewrite = (planet: Buffer, origin: string) => Buffer.from(planet.toString('utf8').replaceAll(UPSTREAM, origin));

async function sendFile(file: string, root: string, range: string | undefined, response: ServerResponse) {
  const full = path.resolve(file);
  const info = full.startsWith(path.resolve(root) + path.sep) ? await stat(full).catch(() => null) : null;
  if (!info?.isFile()) return void response.writeHead(404).end();
  response.setHeader('Content-Type', TYPES[path.extname(full).toLowerCase()] ?? 'application/octet-stream');
  response.setHeader('Accept-Ranges', 'bytes');
  const match = /^bytes=(\d+)-(\d*)$/.exec(range ?? '');
  const from = match ? Number(match[1]) : 0;
  const to = match?.[2] ? Math.min(Number(match[2]), info.size - 1) : info.size - 1;
  if (match) response.setHeader('Content-Range', `bytes ${from}-${to}/${info.size}`);
  response.writeHead(match ? 206 : 200, { 'Content-Length': to - from + 1 });
  createReadStream(full, { start: from, end: to }).pipe(response);
}
