import 'server-only';

import { dataFile } from '@film/db';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';

const TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.aac': 'audio/aac' };

/** Plik z `data/` z obsługą `Range` (bez niej nie da się przewijać filmu). */
export async function sendFile(request: Request, relative: string, options: { download?: string; cache?: string } = {}): Promise<Response> {
  const file = dataFile(relative);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return new Response(null, { status: 404 });
  const headers = new Headers({
    'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': options.cache ?? 'private, max-age=31536000, immutable',
    ...(options.download ? { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(options.download)}` } : {}),
  });
  const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  let [from, to] = [0, info.size - 1];
  if (match && (match[1] || match[2])) {
    // `bytes=-500` to ostatnie 500 bajtów.
    from = match[1] ? Number(match[1]) : Math.max(0, info.size - Number(match[2]));
    to = match[1] && match[2] ? Math.min(Number(match[2]), info.size - 1) : info.size - 1;
    if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${info.size}` } });
    headers.set('Content-Range', `bytes ${from}-${to}/${info.size}`);
  }
  headers.set('Content-Length', String(to - from + 1));
  const body = Readable.toWeb(createReadStream(file, { start: from, end: to })) as unknown as ReadableStream;
  return new Response(body, { status: headers.has('Content-Range') ? 206 : 200, headers });
}
