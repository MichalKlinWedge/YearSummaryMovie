'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import { say } from './ui';

const SIDECAR = /^(.+?\.(?:jpe?g|png|webp|hei[cf]|avif|mp4|mov|m4v))(?:\.[a-z-]*)?\.json$/i;
const KNOWN = /\.(jpe?g|png|webp|hei[cf]|avif|tiff?|mp4|mov|m4v|webm|3gp|mkv|gpx|zip|json)$/i;

/** Pliki z katalogu upuszczonego na stronę, razem z podkatalogami. */
async function filesOf(transfer: DataTransfer): Promise<File[]> {
  const entries = [...transfer.items].flatMap((item) => item.webkitGetAsEntry() ?? []);
  const walk = async (entry: FileSystemEntry): Promise<File[]> => {
    if (entry.isFile) return new Promise((resolve) => (entry as FileSystemFileEntry).file((file) => resolve([file]), () => resolve([])));
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const all: FileSystemEntry[] = [];
    for (;;) {
      const part = await new Promise<FileSystemEntry[]>((resolve) => reader.readEntries(resolve, () => resolve([])));
      if (part.length === 0) break;
      all.push(...part);
    }
    return (await Promise.all(all.map(walk))).flat();
  };
  return (await Promise.all(entries.map(walk))).flat();
}

export function Upload({ projectId, tripId, compact = false }: { projectId: string; tripId?: string; compact?: boolean }) {
  const router = useRouter();
  const [over, setOver] = useState(false);
  const [state, setState] = useState<{ done: number; all: number } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);

  async function send(list: File[]) {
    const known = list.filter((file) => KNOWN.test(file.name) && !file.name.startsWith('.'));
    const sidecars = new Map<string, string>();
    const wanted: File[] = [];
    for (const file of known) {
      const owner = SIDECAR.exec(file.name)?.[1];
      if (!owner) wanted.push(file);
      else {
        const data = JSON.parse(await file.text().catch(() => 'null') || 'null') as Record<string, unknown> | null;
        if (data?.photoTakenTime) sidecars.set(owner, JSON.stringify({ photoTakenTime: data.photoTakenTime, geoData: data.geoData, geoDataExif: data.geoDataExif }));
      }
    }
    if (wanted.length === 0) return say('Nie ma tu zdjęć, klipów, GPX ani ZIP.', true);
    setProblems([]);
    let done = 0;
    const count = { new: 0, moved: 0, known: 0 };
    setState({ done, all: wanted.length });
    const queue = [...wanted];
    await Promise.all(Array.from({ length: 3 }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const name = file.name;
        try {
          const response = await fetch(`/api/rok/${projectId}/pliki`, { method: 'POST', body: file, headers: { 'x-file-name': encodeURIComponent(name), ...(tripId ? { 'x-trip': tripId } : {}), ...(sidecars.has(name) ? { 'x-sidecar': encodeURIComponent(sidecars.get(name)!) } : {}) } });
          const answer = (await response.json()) as { error?: string; was?: keyof typeof count };
          if (answer.error) setProblems((all) => [...all, `${name}: ${answer.error}`]);
          else count[answer.was ?? 'new'] += 1;
        } catch {
          setProblems((all) => [...all, `${name}: połączenie przerwane`]);
        }
        done += 1;
        setState({ done, all: wanted.length });
      }
    }));
    setState(null);
    const report = [
      count.new ? `Wgrane pliki: ${count.new}. Opracowanie trwa w tle.` : '',
      count.moved ? `Przeniesione z innego wyjazdu: ${count.moved}.` : '',
      count.known ? `Już były ${tripId ? 'w tym wyjeździe' : 'w projekcie'}: ${count.known}.` : '',
    ].filter(Boolean).join(' ');
    if (report) say(report);
    router.refresh();
  }

  return (
    <div
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => { event.preventDefault(); setOver(false); void filesOf(event.dataTransfer).then(send); }}
      className={`rounded-xl border-2 border-dashed ${over ? 'border-clay bg-sand' : 'border-line bg-sheet'} ${compact ? 'p-4' : 'p-6 text-center'}`}
    >
      {state ? (
        <div role="status">
          <p className="text-sm font-medium">Wgrywanie: {state.done} z {state.all}. Nie zamykaj tej karty.</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-sand"><div className="h-full bg-clay transition-[width]" style={{ width: `${(state.done / state.all) * 100}%` }} /></div>
        </div>
      ) : (
        <>
          {compact ? null : <p className="font-display text-lg font-semibold">Upuść tu zdjęcia z całego roku</p>}
          <p className="hint">{compact ? 'Zdjęcia, klipy i ślad GPX do tego wyjazdu.' : 'Cały folder, ZIP z Google Takeout, klipy, ślady GPX albo plik roku z Expedition Plannera.'}</p>
          <div className={`mt-3 flex flex-wrap gap-2 ${compact ? '' : 'justify-center'}`}>
            <button type="button" className={compact ? 'btn' : 'btn btn-main'} onClick={() => files.current?.click()}>Wybierz pliki</button>
            <button type="button" className="btn" onClick={() => folder.current?.click()}>Wybierz folder</button>
          </div>
        </>
      )}
      {problems.length > 0 ? <details className="mt-3 text-left text-sm"><summary className="font-medium text-clay-deep">Pominięte pliki: {problems.length}</summary><ul className="mt-2 max-h-40 space-y-1 overflow-auto">{problems.map((problem, i) => <li key={i}>{problem}</li>)}</ul></details> : null}
      <input ref={files} type="file" multiple hidden aria-label="Pliki" onChange={(event) => { void send([...(event.target.files ?? [])]); event.target.value = ''; }} />
      <input ref={folder} type="file" multiple hidden aria-label="Folder" {...{ webkitdirectory: '' }} onChange={(event) => { void send([...(event.target.files ?? [])]); event.target.value = ''; }} />
    </div>
  );
}
