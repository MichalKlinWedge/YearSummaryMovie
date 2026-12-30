import { bundle } from '@remotion/bundler';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const entry = createRequire(import.meta.url).resolve('@film/film/src/entry.tsx');
const roots = [path.dirname(entry), path.resolve(path.dirname(entry), '../../core/src')];

/** Odcisk kodu animacji: po jego zmianie gotowe klipy scen są nieaktualne. */
export const codeHash = (() => {
  const hash = createHash('sha1');
  for (const root of roots) for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => /\.(tsx?|json)$/.test(name) && !name.includes('__tests__')).sort()) hash.update(file).update(readFileSync(path.join(root, file)));
  return hash.digest('hex').slice(0, 12);
})();

let ready: Promise<string> | null = null;
/** Paczka kompozycji dla Chromium, budowana raz na uruchomienie workera. */
export function bundleFilm(dataDir: string): Promise<string> {
  ready ??= bundle({ entryPoint: entry, rootDir: path.resolve(path.dirname(entry), '..'), outDir: path.join(dataDir, 'cache', 'bundle', codeHash), enableCaching: false });
  return ready;
}
