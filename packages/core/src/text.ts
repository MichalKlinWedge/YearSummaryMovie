import isoCountries from 'i18n-iso-countries';
import pl from 'i18n-iso-countries/langs/pl.json' with { type: 'json' };

isoCountries.registerLocale(pl);

const SHORT: Record<string, string> = { GB: 'Wielka Brytania', US: 'USA', CZ: 'Czechy', RU: 'Rosja', MD: 'Mołdawia', VA: 'Watykan', TR: 'Turcja', KR: 'Korea Południowa', AE: 'Emiraty Arabskie' };
/** Polska nazwa kraju z kodu ISO; nieznany kod zostaje kodem. */
export const countryName = (code: string): string => SHORT[code] ?? isoCountries.getName(code, 'pl') ?? code;

/** „1 dzień”, „2 dni”, „5 dni”: forma dla 1, dla 2–4 i dla reszty. */
export function plural(count: number, one: string, few: string, many: string): string {
  const [ten, hundred] = [Math.abs(count) % 10, Math.abs(count) % 100];
  if (count === 1) return one;
  return Number.isInteger(count) && ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? few : many;
}
export const counted = (count: number, one: string, few: string, many: string) => `${formatNumber(count)} ${plural(count, one, few, many)}`;

/** Liczba po polsku: „2 790”, „12,4”. */
export const formatNumber = (value: number, decimals = 0): string => value.toLocaleString('pl-PL', { maximumFractionDigits: decimals, useGrouping: true }).replace(/[\u00a0\u202f]/g, ' ');

export const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'] as const;
const MONTHS_OF = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'] as const;

const parts = (date: string) => ({ year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) - 1, day: Number(date.slice(8, 10)) });
/** „3 maja” z daty `YYYY-MM-DD`. */
export const dayMonth = (date: string): string => `${parts(date).day} ${MONTHS_OF[parts(date).month]}`;
/** „3–7 maja”, „28 kwietnia – 3 maja”. */
export function dateRange(from: string, to: string): string {
  if (from === to) return dayMonth(from);
  return from.slice(0, 7) === to.slice(0, 7) ? `${parts(from).day}–${dayMonth(to)}` : `${dayMonth(from)} – ${dayMonth(to)}`;
}
export const monthOf = (date: string): number => parts(date).month;

const DAY = 86_400_000;
export const dayNumber = (date: string): number => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY);
export const dateOf = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10);
/** Liczba dni kalendarzowych razem z obiema granicami. */
export const daysBetween = (from: string, to: string): number => Math.max(0, dayNumber(to) - dayNumber(from) + 1);
