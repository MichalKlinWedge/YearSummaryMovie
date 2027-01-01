import { FACT_SOURCE_LABEL } from '@film/core';
import { type facts, fromSource, type notes } from '@film/db';

type Row = Pick<typeof facts.$inferSelect, 'id' | 'key' | 'text' | 'source' | 'state'>;
export type Proposal = { id: string; text: string; label: string; /** Notatka, z której powstał fakt. */ note?: string };

const ofPlace = (fact: Row, stopIds: readonly string[]) => stopIds.some((id) => fromSource(fact, id));
export const factLabel = (fact: Row, stopIds: readonly string[]) => (fact.source !== 'ai' ? FACT_SOURCE_LABEL[fact.source] : ofPlace(fact, stopIds) ? 'AI o miejscu' : 'AI z notatki');

/** Propozycje jednego wyjazdu: najpierw własne wspomnienia, potem ciekawostki. */
export function proposalsOf(rows: readonly Row[], stopIds: readonly string[], texts: readonly Pick<typeof notes.$inferSelect, 'id' | 'text'>[] = []): Proposal[] {
  return rows.filter((fact) => fact.state === 'proposed').sort((a, b) => Number(ofPlace(a, stopIds)) - Number(ofPlace(b, stopIds))).map((fact) => {
    const note = texts.find((each) => fromSource(fact, each.id))?.text;
    return { id: fact.id, text: fact.text, label: factLabel(fact, stopIds), ...(note ? { note } : {}) };
  });
}
