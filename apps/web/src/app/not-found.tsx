import Link from 'next/link';

export default function NotFound() {
  return <main className="mx-auto max-w-lg px-4 py-24 text-center"><h1>Tu nic nie ma</h1><p className="hint mt-3">Strona nie istnieje albo należy do kogoś innego.</p><Link href="/" className="btn btn-main mt-6">Wróć do swoich lat</Link></main>;
}
