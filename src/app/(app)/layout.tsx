import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { LiveProvider } from '@/components/live';
import { Nav } from '@/components/nav';
import { currentUser } from '@/server/auth/session';

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!(await currentUser())) redirect('/start');
  return (
    <LiveProvider>
      <div className="flex h-dvh flex-col overflow-hidden md:flex-row">
        <Nav />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">{children}</div>
      </div>
    </LiveProvider>
  );
}
