/** Konta Gemini z pliku .env. Klucz zostaje na serwerze: do przeglądarki idą tylko numer i nazwa. */

export type GeminiAccount = { id: number; name: string; key: string };

const SLOTS = [1, 2, 3];
/** `GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`; opcjonalna nazwa w `GEMINI_NAME`, `GEMINI_NAME_2`, `GEMINI_NAME_3`. */
export function geminiAccounts(env: Record<string, string | undefined> = process.env): GeminiAccount[] {
  return SLOTS.flatMap((id) => {
    const end = id === 1 ? '' : `_${id}`;
    const key = env[`GEMINI_API_KEY${end}`]?.trim();
    return key ? [{ id, name: env[`GEMINI_NAME${end}`]?.trim() || `Konto ${id}`, key }] : [];
  });
}

/** Wybrane konto, a gdy jego klucz zniknął z .env, pierwsze z pozostałych. `null` bez żadnego klucza. */
export const geminiAccount = (id: number | undefined, accounts = geminiAccounts()): GeminiAccount | null => accounts.find((each) => each.id === id) ?? accounts[0] ?? null;

export const hasGemini = () => geminiAccounts().length > 0;
