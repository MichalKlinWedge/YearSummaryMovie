import 'server-only';

import { type Point, readPoint } from '@film/core';
import { cityNear } from '@film/db';
import { refresh } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';

export type Result = { error?: string; done?: string; value?: string } | null;
/** Błąd, który ma zobaczyć użytkownik. */
export class Said extends Error {}

/** Wspólna otoczka akcji: komunikat zamiast wyjątku i odświeżony ekran. */
export async function act(work: () => Promise<Result | void>): Promise<Result> {
  try {
    const result = await work();
    refresh();
    return result ?? { done: '' };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof Said) return { error: error.message };
    if (error instanceof z.ZodError) return { error: error.issues[0]?.message ?? 'Sprawdź pola formularza.' };
    console.error(error);
    return { error: 'Coś poszło nie tak. Szczegóły są w logu serwera.' };
  }
}

export const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Podaj datę.');
export const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

/** Miejsce z `CityField`: wybrane z listy albo nazwa i współrzędne z ręki (`typed`). `null`, gdy nic nie podano. */
export function placeFrom(form: FormData): (Point & { name: string; country: string | null; typed: boolean }) | null {
  const [name, typed] = [text(form, 'name'), form.has('at')];
  if (!typed) return text(form, 'lat') ? { name, country: text(form, 'country') || null, lat: Number(text(form, 'lat')), lng: Number(text(form, 'lng')), typed } : null;
  if (!name) throw new Said('Podaj nazwę miejscowości.');
  const at = readPoint(text(form, 'at'));
  if (!at) throw new Said('Nie rozumiem współrzędnych. Podaj je tak: 51.1079, 17.0385');
  return { name, country: cityNear(at)?.country ?? null, ...at, typed };
}
