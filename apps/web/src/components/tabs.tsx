'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Tabs({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
      {items.map((item) => <Link key={item.href} href={item.href} aria-current={path === item.href ? 'page' : undefined} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap ${path === item.href ? 'border-clay' : 'border-transparent text-soft hover:text-ink'}`}>{item.label}</Link>)}
    </nav>
  );
}
