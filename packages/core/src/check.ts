import type { Fact } from './year.ts';

/**
 * Kontrola tekstu lektora bez AI: każda liczba musi wystąpić w faktach sceny (błąd), a nazwa własna spoza faktów
 * daje ostrzeżenie. Polska odmiana: porównujemy początki słów.
 */

export type TextIssue = { level: 'error' | 'warning'; text: string };

/** Liczby z tekstu: „2 790”, „12,4”, „2026”. */
export function numbersIn(text: string): number[] {
  return [...text.replace(/[\u00a0\u202f]/g, ' ').matchAll(/\d{1,3}(?: \d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g)].map((match) => Number(match[0].replace(/ /g, '').replace(',', '.')));
}

const WORDS: [RegExp, number][] = [
  [/^(dwa|dwie|dwóch|dwoma|dwaj)$/, 2], [/^(trzy|trzech|trzej|trzema)$/, 3], [/^(cztery|czterech|czterema)$/, 4], [/^(pięć|pięciu)$/, 5], [/^(sześć|sześciu)$/, 6],
  [/^(siedem|siedmiu)$/, 7], [/^(osiem|ośmiu)$/, 8], [/^(dziewięć|dziewięciu)$/, 9], [/^(dziesięć|dziesięciu)$/, 10], [/^(jedenaście|jedenastu)$/, 11], [/^(dwanaście|dwunastu)$/, 12],
  [/^(dwadzieścia|dwudziestu)$/, 20], [/^(trzydzieści|trzydziestu)$/, 30], [/^(sto|stu)$/, 100], [/^(tysiąc|tysiące|tysięcy)$/, 1000],
];

const wordsIn = (text: string) => text.match(/[\p{L}-]+/gu) ?? [];
const spelledValue = (word: string) => WORDS.find(([pattern]) => pattern.test(word.toLocaleLowerCase('pl')))?.[1];

const stem = (word: string) => word.toLocaleLowerCase('pl').slice(0, Math.max(3, Math.min(5, word.length - 2)));
/** Na początku zdania wielka litera nic nie znaczy, a te słowa bywają wielkie z grzeczności albo ze zwyczaju. */
const COMMON = new Set(['ziemi', 'ziem', 'wy', 'was', 'wam', 'pola', 'euro']);

export function checkNarration(text: string, facts: readonly Pick<Fact, 'text' | 'value'>[], extra: readonly string[] = []): TextIssue[] {
  const source = [...facts.map((fact) => fact.text), ...extra].join(' ');
  const known = new Set([...numbersIn(source), ...wordsIn(source).flatMap((word) => spelledValue(word) ?? []), ...facts.flatMap((fact) => (fact.value === undefined ? [] : [fact.value]))]);
  const issues: TextIssue[] = [];
  for (const value of new Set(numbersIn(text))) if (!known.has(value)) issues.push({ level: 'error', text: `Liczby ${String(value).replace('.', ',')} nie ma w faktach tej sceny.` });
  for (const word of new Set(wordsIn(text))) {
    const value = spelledValue(word);
    if (value !== undefined && !known.has(value)) issues.push({ level: 'warning', text: `Sprawdź liczbę „${word}”: nie ma jej w faktach.` });
  }
  const stems = new Set(wordsIn(source).map(stem));
  for (const match of text.matchAll(/(?<=[\p{Ll}\d,;] )\p{Lu}[\p{L}-]{2,}/gu)) {
    const word = match[0];
    if (!stems.has(stem(word)) && ![...stems].some((each) => each.length >= 4 && word.toLocaleLowerCase('pl').startsWith(each.slice(0, 4))) && !COMMON.has(word.toLocaleLowerCase('pl'))) issues.push({ level: 'warning', text: `Nazwy „${word}” nie ma w faktach.` });
  }
  return issues;
}
