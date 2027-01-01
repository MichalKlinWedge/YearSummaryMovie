import { setFact } from '@/actions/year';
import type { Proposal } from '@/lib/facts';

import { Act } from './ui';

/** Propozycje faktów od AI do zatwierdzenia albo odrzucenia. */
export function Proposals({ projectId, items }: { projectId: string; items: readonly Proposal[] }) {
  return (
    <ul className="mt-2 divide-y divide-line">
      {items.map((fact) => (
        <li key={fact.id} className="py-3 text-sm">
          <p>{fact.text}</p>
          {fact.note ? <p className="mt-1 whitespace-pre-wrap text-soft">Notatka: {fact.note}</p> : null}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="pill">{fact.label}</span>
            <Act className="btn btn-quiet ml-auto" run={setFact.bind(null, projectId, fact.id, 'confirmed')}>Zatwierdź</Act>
            <Act className="btn btn-quiet" run={setFact.bind(null, projectId, fact.id, 'rejected')}>Odrzuć</Act>
          </div>
        </li>
      ))}
    </ul>
  );
}
