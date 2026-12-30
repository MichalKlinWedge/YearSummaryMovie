import { existsSync } from 'node:fs';
import path from 'node:path';

/** Katalog danych: `DATA_DIR` albo `data/` w głównym katalogu repozytorium (web i worker startują w `apps/…`). */
export function dataDir(): string {
  if (process.env.DATA_DIR) return path.resolve(process.env.DATA_DIR);
  const root = ['.', '../..'].map((dir) => path.resolve(/* turbopackIgnore: true */ process.cwd(), dir)).find((dir) => existsSync(path.join(dir, 'packages', 'db')));
  return path.join(root ?? process.cwd(), 'data');
}

/** Ścieżka pliku w katalogu danych; nazwa spoza niego (`..`) to błąd. */
export function dataFile(relative: string): string {
  const root = dataDir();
  const full = path.resolve(root, relative);
  if (!full.startsWith(root + path.sep)) throw new Error('Plik poza katalogiem danych.');
  return full;
}
