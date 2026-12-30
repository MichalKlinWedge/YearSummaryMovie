import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { sharedRender } from '@/lib/share';

type Props = { params: Promise<{ token: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await sharedRender((await params).token))?.title ?? 'Film' };
}

export default async function Shared({ params }: Props) {
  const { token } = await params;
  const shared = await sharedRender(token);
  if (!shared) notFound();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-ink p-4 text-white">
      <video controls playsInline preload="metadata" src={`/api/s/${token}`} className="max-h-[82vh] w-full max-w-6xl rounded-lg bg-black" />
      <h1 className="text-center">{shared.title}</h1>
    </main>
  );
}
