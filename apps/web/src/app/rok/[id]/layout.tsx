import { activity } from '@film/db';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { Activity } from '@/components/activity';
import { Shell } from '@/components/shell';
import { Tabs } from '@/components/tabs';
import { ownProject } from '@/lib/server';

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await ownProject((await params).id)).project.title };
}

export default async function YearLayout({ params, children }: Props & { children: ReactNode }) {
  const { db, project } = await ownProject((await params).id);
  const base = `/rok/${project.id}`;
  return (
    <Shell crumbs={[{ href: base, label: project.title }]}>
      <Tabs items={[{ href: base, label: 'Wyjazdy' }, { href: `${base}/zdjecia`, label: 'Zdjęcia' }, { href: `${base}/fakty`, label: 'Fakty' }, { href: `${base}/filmy`, label: 'Filmy' }, { href: `${base}/ustawienia`, label: 'Ustawienia roku' }]} />
      <Activity projectId={project.id} first={await activity(db, project.id)} />
      {children}
    </Shell>
  );
}
