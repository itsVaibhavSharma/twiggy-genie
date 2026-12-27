import type { ReactNode } from 'react';
import { cx } from './ui';

/** The scrolling column every signed-in page except the chat sits in. */
export function Page({
  title,
  intro,
  wide,
  children,
}: {
  title: string;
  intro?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-surface">
      <div className={cx('mx-auto px-4 py-8 sm:px-8', wide ? 'max-w-5xl' : 'max-w-3xl')}>
        <h1 className="display text-3xl sm:text-4xl">{title}</h1>
        {intro && <div className="mt-2 max-w-prose text-lg text-muted">{intro}</div>}
        <div className="mt-8">{children}</div>
      </div>
    </main>
  );
}
