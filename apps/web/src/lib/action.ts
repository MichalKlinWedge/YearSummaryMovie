import 'server-only';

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
