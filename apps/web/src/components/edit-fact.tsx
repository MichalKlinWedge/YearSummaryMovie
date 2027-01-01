'use client';

import { useState } from 'react';

import { editFact } from '@/actions/year';

import { useAct } from './ui';

/** Treść faktu od AI z poprawianiem na miejscu. Własna wersja jest od razu zatwierdzona. */
export function EditFact({ projectId, id, text, submit }: { projectId: string; id: string; text: string; submit: string }) {
  const [open, setOpen] = useState(false);
  const [pending, act] = useAct();
  if (!open) return <p>{text} <button type="button" className="ml-1 text-soft underline hover:text-ink" aria-label={`Popraw: ${text}`} onClick={() => setOpen(true)}>Popraw</button></p>;
  return (
    <form className="space-y-2" onSubmit={(event) => {
      event.preventDefault();
      const next = String(new FormData(event.currentTarget).get('text') ?? '');
      act(() => editFact(projectId, id, next), () => setOpen(false));
    }}>
      <textarea className="field" name="text" rows={3} required maxLength={1000} defaultValue={text} aria-label="Treść faktu" autoFocus />
      <div className="flex flex-wrap gap-2"><button className="btn" disabled={pending}>{pending ? 'Chwila…' : submit}</button><button type="button" className="btn btn-quiet" disabled={pending} onClick={() => setOpen(false)}>Anuluj</button></div>
    </form>
  );
}
