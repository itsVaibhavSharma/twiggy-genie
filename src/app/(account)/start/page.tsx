import type { Metadata } from 'next';
import Link from 'next/link';
import { GuestForm } from '@/components/account-forms';
import { safeNext } from '@/lib/safe-next';

export const metadata: Metadata = { title: 'Start ordering' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function StartPage({ searchParams }: { searchParams: SearchParams }) {
  const next = safeNext((await searchParams).next);
  const query = `?next=${encodeURIComponent(next)}`;
  return (
    <>
      <h1 className="display text-4xl">What can you eat?</h1>
      <p className="mt-2 mb-8 text-lg text-muted">
        No account needed. If you have one,{' '}
        <Link href={`/login${query}`} className="text-link underline underline-offset-4">
          log in
        </Link>
        .
      </p>
      <GuestForm next={next} />
    </>
  );
}
