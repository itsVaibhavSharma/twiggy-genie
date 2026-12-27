import type { Metadata } from 'next';
import Link from 'next/link';
import { SignupForm } from '@/components/account-forms';
import { safeNext } from '@/lib/safe-next';

export const metadata: Metadata = { title: 'Create account' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SignupPage({ searchParams }: { searchParams: SearchParams }) {
  const next = safeNext((await searchParams).next);
  const query = `?next=${encodeURIComponent(next)}`;
  return (
    <>
      <h1 className="display text-4xl">Create your account</h1>
      <p className="mt-2 mb-8 text-lg text-muted">
        Already have one?{' '}
        <Link href={`/login${query}`} className="text-link underline underline-offset-4">
          Log in
        </Link>
        .
      </p>
      <SignupForm next={next} />
    </>
  );
}
