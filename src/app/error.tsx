'use client';

import { Button } from '@/components/ui';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-lg px-4 py-24">
      <h1 className="display text-4xl">Something broke on our side</h1>
      <p className="mt-3 text-lg">Your cart and orders are safe. Try loading this again.</p>
      <Button className="mt-6" onClick={reset}>
        Try again
      </Button>
      {error.digest && <p className="mt-6 font-ticket text-muted text-sm">Reference {error.digest}</p>}
    </main>
  );
}
