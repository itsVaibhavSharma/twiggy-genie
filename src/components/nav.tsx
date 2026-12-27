'use client';

import { CookingPot, MessageCircle, Plug, ReceiptText, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLive } from './live';
import { cx, Logo } from './ui';

const LINKS = [
  { href: '/genie', label: 'Genie', icon: MessageCircle },
  { href: '/restaurants', label: 'Restaurants', icon: CookingPot },
  { href: '/orders', label: 'Orders', icon: ReceiptText },
  { href: '/connect', label: 'Connect', icon: Plug },
  { href: '/settings', label: 'Settings', icon: SlidersHorizontal },
];

/** A leaf-green rail on wide screens, a tab bar within thumb reach on phones. */
export function Nav() {
  const pathname = usePathname();
  const { orders } = useLive();
  const active = [...orders.values()].filter(
    (order) => !['DELIVERED', 'CANCELLED'].includes(order.status),
  ).length;

  return (
    <nav
      aria-label="Main"
      className="order-last flex shrink-0 bg-leaf text-on-leaf max-md:pb-[env(safe-area-inset-bottom)] md:order-first md:w-52 md:flex-col md:px-3 md:py-5"
    >
      <Link href="/genie" className="mb-6 px-3 max-md:hidden">
        <Logo />
      </Link>
      <ul className="flex w-full md:flex-col md:gap-1">
        {LINKS.map(({ href, label, icon: Icon }) => {
          const current = pathname.startsWith(href);
          return (
            <li key={href} className="flex-1 md:flex-none">
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cx(
                  'relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.8125rem] md:min-h-11 md:flex-row md:justify-start md:gap-3 md:rounded-lg md:px-3 md:text-[1.0625rem]',
                  current
                    ? 'font-semibold text-haldi md:bg-leaf-deep'
                    : 'text-on-leaf-muted hover:text-on-leaf',
                )}
              >
                <Icon aria-hidden className="size-5" />
                {label}
                {href === '/orders' && active > 0 && (
                  <span className="grid min-w-5 place-items-center rounded-full bg-haldi px-1.5 font-semibold text-on-haldi text-xs leading-5 max-md:absolute max-md:top-1 max-md:left-[58%] md:ml-auto">
                    <span className="sr-only">Active: </span>
                    {active}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
