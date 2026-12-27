'use client';

import { Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { ApiError, api, messageOf } from '@/lib/api';
import type { Cart } from '@/server/commerce/cart';
import { useLive } from './live';
import { Button } from './ui';

/** Adds one dish. If the cart holds food from elsewhere, asks before throwing that away. */
export function AddButton({ dishId, name, disabled }: { dishId: string; name: string; disabled?: boolean }) {
  const { cart, setCart, notify } = useLive();
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const inCart = cart?.lines.find((line) => line.dishId === dishId && line.memberId === null)?.quantity;

  const add = async (replaceCart: boolean) => {
    dialog.current?.close();
    setBusy(true);
    try {
      const result = await api<{ cart: Cart }>('/api/v1/cart/items', {
        method: 'POST',
        body: { dishId, replaceCart },
      });
      setCart(result.cart);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CART_RESTAURANT_MISMATCH') dialog.current?.showModal();
      else notify(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        kind="quiet"
        busy={busy}
        disabled={disabled}
        onClick={() => add(false)}
        aria-label={inCart ? `Add another ${name}, ${inCart} in the cart` : `Add ${name}`}
      >
        {!busy && <Plus aria-hidden className="size-4" />}
        {inCart ? `${inCart} added` : 'Add'}
      </Button>
      <dialog
        ref={dialog}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-surface p-6 text-ink backdrop:bg-black/50"
      >
        <h2 className="display text-xl">Start a new cart?</h2>
        <p className="mt-2">
          One order comes from one restaurant. Adding {name} empties the cart you have from{' '}
          {cart?.restaurant?.name ?? 'the other restaurant'}.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => add(true)}>Empty it and add this</Button>
          <Button kind="quiet" onClick={() => dialog.current?.close()}>
            Keep my cart
          </Button>
        </div>
      </dialog>
    </>
  );
}
