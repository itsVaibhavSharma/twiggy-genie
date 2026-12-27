import type { Metadata } from 'next';
import Link from 'next/link';
import { LoginForm } from '@/components/account-forms';
import { safeNext } from '@/lib/safe-next';

export const metadata: Metadata = { title: 'Log in' };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const next = safeNext((await searchParams).next);
  const query = `?next=${encodeURIComponent(next)}`;
  return (
    <>
      <h1 className="display text-4xl">Welcome back</h1>
      <p className="mt-2 mb-8 text-lg text-muted">
        New here?{' '}
        <Link href={`/start${query}`} className="text-link underline underline-offset-4">
          Start as a guest
        </Link>{' '}
        or{' '}
        <Link href={`/signup${query}`} className="text-link underline underline-offset-4">
          create an account
        </Link>
        .
      </p>
      <LoginForm next={next} />
    </>
  );
}
