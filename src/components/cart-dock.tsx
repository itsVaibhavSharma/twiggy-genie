'use client';

import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { rupees } from '@/lib/domain';
import { useLive } from './live';
import { Ticket } from './ticket';

/** The ticket beside the page when there is room, behind a bar with the running total when there is not. */
export function CartDock() {
  const { cart } = useLive();
  const router = useRouter();
  const sheet = useRef<HTMLDialogElement>(null);
  const showOrders = () => {
    sheet.current?.close();
    router.push('/orders');
  };

  return (
    <>
      <aside className="w-88 shrink-0 overflow-y-auto p-5 max-lg:hidden">
        <Ticket onPlaced={showOrders} />
      </aside>

      {cart && cart.itemCount > 0 && (
        <button
          type="button"
          onClick={() => sheet.current?.showModal()}
          className="order-first flex min-h-12 shrink-0 items-center justify-between gap-4 bg-paper px-4 font-semibold text-paper-ink lg:hidden"
        >
          <span className="truncate">{cart.restaurant?.name}</span>
          <span className="shrink-0 font-ticket">
            {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'}, {rupees(cart.total)}
          </span>
        </button>
      )}
      <dialog
        ref={sheet}
        aria-label="Your cart"
        className="mt-auto mb-0 max-h-[88dvh] w-full max-w-none bg-transparent px-3 pb-3 backdrop:bg-black/50 sm:mx-auto sm:max-w-md lg:hidden"
      >
        <button
          type="button"
          aria-label="Close cart"
          onClick={() => sheet.current?.close()}
          className="mb-2 ml-auto grid size-11 place-items-center rounded-full bg-paper text-paper-ink"
        >
          <X aria-hidden className="size-5" />
        </button>
        <Ticket onPlaced={showOrders} />
      </dialog>
    </>
  );
}
