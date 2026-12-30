import './globals.css';

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { Messages } from '@/components/ui';

export const metadata: Metadata = { title: { default: 'Film roku', template: '%s · Film roku' }, description: 'Film z podsumowaniem roku podróży', robots: { index: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="pl"><body>{children}<Messages /></body></html>;
}
