import { setFact } from '@/actions/year';
import type { Proposal } from '@/lib/facts';

import { EditFact } from './edit-fact';
import { Act } from './ui';

/** Propozycje faktów od AI do zatwierdzenia, poprawienia albo odrzucenia. */
export function Proposals({ projectId, items }: { projectId: string; items: readonly Proposal[] }) {
  return (
    <ul className="mt-2 divide-y divide-line">
      {items.map((fact) => (
        <li key={fact.id} className="group py-3 text-sm">
          <EditFact projectId={projectId} id={fact.id} text={fact.text} submit="Zapisz i zatwierdź" />
          {fact.note ? <p className="mt-1 whitespace-pre-wrap text-soft">Notatka: {fact.note}</p> : null}
          {/* W trakcie poprawiania „Zatwierdź” przyjęłoby starą treść. */}
          <div className="mt-2 flex flex-wrap items-center gap-2 group-has-[textarea]:hidden">
            <span className="pill">{fact.label}</span>
            <Act className="btn btn-quiet ml-auto" run={setFact.bind(null, projectId, fact.id, 'confirmed')}>Zatwierdź</Act>
            <Act className="btn btn-quiet" run={setFact.bind(null, projectId, fact.id, 'rejected')}>Odrzuć</Act>
          </div>
        </li>
      ))}
    </ul>
  );
}
