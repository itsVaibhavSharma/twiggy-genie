import Link from 'next/link';
import { buttonClass } from '@/components/ui';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-24">
      <h1 className="display text-4xl">That is not on the menu</h1>
      <p className="mt-3 text-lg">The page does not exist, or it belongs to someone else.</p>
      <Link href="/genie" className={buttonClass('primary', 'mt-6')}>
        Back to Genie
      </Link>
    </main>
  );
}
