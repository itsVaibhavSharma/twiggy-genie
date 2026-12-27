import type { Metadata } from 'next';
import Link from 'next/link';
import { GroupOrder } from '@/components/group-order';
import { Logo } from '@/components/ui';

export const metadata: Metadata = { title: 'Group order', robots: { index: false } };

export default async function GroupPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <div className="min-h-dvh">
      <header className="bg-leaf px-4 py-4 text-on-leaf sm:px-8">
        <Link href="/" className="inline-block">
          <Logo />
        </Link>
      </header>
      <GroupOrder code={code} />
    </div>
  );
}
