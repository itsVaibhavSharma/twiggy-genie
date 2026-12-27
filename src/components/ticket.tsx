'use client';

import { Check, Clock, Copy, MapPin, Minus, Plus, TriangleAlert, Users } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { ApiError, api, messageOf } from '@/lib/api';
import { allergenLabel, DIET_LABELS, rupees } from '@/lib/domain';
import type { Cart, CartLine } from '@/server/commerce/cart';
import type { Placement, Preview } from '@/server/commerce/checkout';
import type { Order } from '@/server/commerce/orders';
import { Spice, VegMark } from './food';
import { useLive } from './live';
import { Button, cx } from './ui';

export function Stepper({
  quantity,
  name,
  max = 50,
  disabled,
  onChange,
}: {
  quantity: number;
  name: string;
  max?: number;
  disabled?: boolean;
  onChange: (quantity: number) => void;
}) {
  const button = 'grid size-8 place-items-center rounded-md hover:bg-black/5 disabled:opacity-40';
  return (
    <span className="inline-flex items-center rounded-lg border border-current/25">
      <button
        type="button"
        className={button}
        disabled={disabled}
        aria-label={`One less ${name}`}
        onClick={() => onChange(quantity - 1)}
      >
        <Minus aria-hidden className="size-4" />
      </button>
      <span className="min-w-6 text-center font-semibold tabular-nums">{quantity}</span>
      <button
        type="button"
        className={button}
        disabled={disabled || quantity >= max}
        aria-label={`One more ${name}`}
        onClick={() => onChange(quantity + 1)}
      >
        <Plus aria-hidden className="size-4" />
      </button>
    </span>
  );
}

function Line({
  line,
  busy,
  onQuantity,
}: {
  line: CartLine;
  busy: boolean;
  onQuantity: (quantity: number) => void;
}) {
  return (
    <li className="animate-print grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 py-2.5">
      <span className="flex items-start gap-2 font-semibold leading-snug">
        <VegMark type={line.vegType} className="mt-0.5" />
        <span>
          {line.name}
          {line.addedBy && <span className="block font-normal text-paper-muted">for {line.addedBy}</span>}
        </span>
      </span>
      <span className="font-ticket text-[0.9375rem] tabular-nums">{rupees(line.lineTotal)}</span>
      <span className="flex items-center gap-3 pl-6">
        <Stepper quantity={line.quantity} name={line.name} disabled={busy} onChange={onQuantity} />
        <Spice level={line.spiceLevel} />
      </span>
      {line.problem && <p className="col-span-2 pl-6 font-medium text-[#a3341f]">{line.problem}</p>}
    </li>
  );
}

function Row({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 [&>svg]:mt-1 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-paper-muted">
      {icon}
      <span>{children}</span>
    </p>
  );
}

type Stage =
  | { step: 'editing' }
  | { step: 'confirm'; confirmationId: string; version: number }
  | { step: 'confirm-again'; confirmationId: string; version: number };

/** The live cart, drawn as the slip a restaurant kitchen works from. Works with or without Genie. */
export function Ticket({ onPlaced, className }: { onPlaced?: (order: Order) => void; className?: string }) {
  const { cart, setCart, setOrder, notify } = useLive();
  const [stage, setStage] = useState<Stage>({ step: 'editing' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A confirmation is only for the cart it was shown with.
  const current: Stage =
    stage.step !== 'editing' && stage.version !== cart?.version ? { step: 'editing' } : stage;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(messageOf(caught));
      if (caught instanceof ApiError) setStage({ step: 'editing' });
    } finally {
      setBusy(false);
    }
  };

  const changeQuantity = (line: CartLine, quantity: number) =>
    run(async () => {
      const result = await api<{ cart: Cart }>(`/api/v1/cart/items/${line.dishId}`, {
        method: 'PATCH',
        body: { quantity, memberId: line.memberId },
      });
      setCart(result.cart);
    });

  const review = () =>
    run(async () => {
      const preview = await api<Preview>('/api/v1/checkout', { method: 'POST', body: {} });
      setCart(preview.cart);
      setStage({ step: 'confirm', confirmationId: preview.confirmation.id, version: preview.cart.version });
    });

  const place = (confirmationId: string, version: number) =>
    run(async () => {
      const result = await api<Placement>('/api/v1/orders', { method: 'POST', body: { confirmationId } });
      if (!result.placed) {
        setStage({ step: 'confirm-again', confirmationId: result.confirmation.id, version });
        return;
      }
      setStage({ step: 'editing' });
      setOrder(result.order);
      notify(`Order placed with ${result.order.restaurant.name}`);
      onPlaced?.(result.order);
    });

  if (!cart?.restaurant || cart.lines.length === 0) {
    return (
      <section aria-label="Your cart" className={cx('ticket px-5 py-9', className)}>
        <h2 className="display text-xl">Your ticket is blank</h2>
        <p className="mt-1.5 text-paper-muted">
          {cart ? 'Dishes appear here as they are added, by you or by Genie.' : 'Loading your cart…'}
        </p>
        {cart && <Restrictions cart={cart} />}
      </section>
    );
  }

  const over = cart.defaultBudget !== null ? cart.total - cart.defaultBudget : 0;
  const blocked = cart.lines.some((line) => line.problem) || !cart.restaurant.isOpen;

  return (
    <section aria-label="Your cart" className={cx('ticket flex flex-col px-5 py-7', className)}>
      <header className="pb-3">
        <h2 className="display text-xl">{cart.restaurant.name}</h2>
        <p className="font-ticket text-sm text-paper-muted">
          {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'}
        </p>
      </header>

      <ul className="ticket-rule min-h-0 divide-y divide-dashed divide-paper-line overflow-y-auto">
        {cart.lines.map((line) => (
          <Line
            key={`${line.dishId}:${line.memberId}`}
            line={line}
            busy={busy}
            onQuantity={(quantity) => changeQuantity(line, quantity)}
          />
        ))}
      </ul>

      <div className="ticket-rule space-y-1.5 pt-3">
        <p className="flex items-baseline justify-between">
          <span className="font-semibold">Total</span>
          <span className="font-ticket text-2xl font-semibold tabular-nums">{rupees(cart.total)}</span>
        </p>
        <Row icon={<Clock aria-hidden />}>About {cart.etaMinutes} minutes</Row>
        <Row icon={<MapPin aria-hidden />}>{cart.address.line}</Row>
        {over > 0 && (
          <Row icon={<TriangleAlert aria-hidden />}>
            {rupees(over)} over your usual {rupees(cart.defaultBudget ?? 0)}
          </Row>
        )}
        {cart.unverifiableAllergens.length > 0 && (
          <Row icon={<TriangleAlert aria-hidden />}>
            Restaurants do not label {cart.unverifiableAllergens.map(allergenLabel).join(', ').toLowerCase()}.
            Please check with them.
          </Row>
        )}
        <Restrictions cart={cart} />
      </div>

      {error && (
        <p role="alert" className="mt-3 font-medium text-[#a3341f]">
          {error}
        </p>
      )}

      <div className="mt-4 space-y-2">
        {current.step === 'editing' && (
          <Button className="w-full" busy={busy} disabled={blocked} onClick={review}>
            Review order
          </Button>
        )}
        {current.step !== 'editing' && (
          <>
            <p className="font-medium">
              {current.step === 'confirm'
                ? `Deliver to ${cart.address.line}?`
                : `This is a big one: ${rupees(cart.total)}. Are you sure?`}
            </p>
            <Button
              className="w-full"
              busy={busy}
              onClick={() => place(current.confirmationId, current.version)}
            >
              {current.step === 'confirm'
                ? `Place order, ${rupees(cart.total)}`
                : `Yes, spend ${rupees(cart.total)}`}
            </Button>
            <button
              type="button"
              className="min-h-11 w-full font-medium text-paper-muted hover:text-paper-ink"
              onClick={() => setStage({ step: 'editing' })}
            >
              Keep editing
            </button>
          </>
        )}
        {current.step === 'editing' && <GroupInvite code={cart.groupCode} />}
      </div>
    </section>
  );
}

function Restrictions({ cart }: { cart: Cart }) {
  const { allergens, diet } = cart.extraRestrictions;
  if (allergens.length === 0 && !diet) return null;
  const parts = [
    diet && `${DIET_LABELS[diet]} only`,
    ...allergens.map((a) => `no ${allergenLabel(a).toLowerCase()}`),
  ];
  return (
    <p className="mt-2">
      <span className="font-semibold">For this order:</span> {parts.filter(Boolean).join(', ')}
    </p>
  );
}

function GroupInvite({ code }: { code: string | null }) {
  const { notify } = useLive();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const share = async () => {
    setBusy(true);
    try {
      const { url } = await api<{ url: string }>('/api/v1/groups', { method: 'POST' });
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Add your food to my Twiggy order', url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        notify('Link copied. Friends can add their own dishes for the next 3 hours.');
        setTimeout(() => setCopied(false), 2500);
      }
    } catch (error) {
      // Closing the share sheet is a choice, not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) notify(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const Icon = copied ? Check : code ? Copy : Users;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={share}
      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-paper-line font-semibold hover:border-paper-muted"
    >
      <Icon aria-hidden className="size-4" />
      {copied ? 'Link copied' : code ? 'Copy group link' : 'Order with friends'}
    </button>
  );
}
