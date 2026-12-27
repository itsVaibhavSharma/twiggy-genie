import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/ui';

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="bg-leaf px-4 py-4 text-on-leaf sm:px-8">
        <Link href="/" className="inline-block">
          <Logo />
        </Link>
      </header>
      <main className="mx-auto max-w-xl px-4 py-10">{children}</main>
    </div>
  );
}
