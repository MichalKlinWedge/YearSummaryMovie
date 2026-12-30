import Link from 'next/link';
import type { ReactNode } from 'react';

import { logOut } from '@/actions/account';
import { currentUser } from '@/lib/server';

export async function Shell({ children, crumbs = [] }: { children: ReactNode; crumbs?: { href: string; label: string }[] }) {
  const user = await currentUser();
  return (
    <>
      <header className="border-b border-line bg-sheet">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
          <Link href="/" className="font-display text-lg font-semibold">Film roku</Link>
          {crumbs.map((crumb) => <span key={crumb.href} className="flex min-w-0 items-center gap-3 text-sm"><span className="text-line" aria-hidden>/</span><Link href={crumb.href} className="truncate hover:underline">{crumb.label}</Link></span>)}
          {user ? (
            <nav className="ml-auto flex items-center gap-1">
              <Link href="/ustawienia" className="btn btn-quiet">Ustawienia</Link>
              <form action={logOut}><button className="btn btn-quiet">Wyloguj</button></form>
            </nav>
          ) : null}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8">{children}</main>
    </>
  );
}
