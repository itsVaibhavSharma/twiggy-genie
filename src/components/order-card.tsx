'use client';

import { Check, CircleX } from 'lucide-react';
import { useState } from 'react';
import { api, messageOf } from '@/lib/api';
import { ORDER_STATUS_LABELS, ORDER_STATUSES, type OrderStatus, rupees } from '@/lib/domain';
import type { Order } from '@/server/commerce/orders';
import { useLive } from './live';
import { Button, cx } from './ui';

const TIME = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});
const JOURNEY = ORDER_STATUSES.filter((status) => status !== 'CANCELLED');

/** An order that keeps itself current. In chat, this is what turns a reply into live tracking. */
export function OrderCard({ order: initial }: { order: Order }) {
  const { orders, setOrder } = useLive();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const order = orders.get(initial.id) ?? initial;
  const reached = new Map(order.timeline.map((event) => [event.status, event.at]));

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      setOrder((await api<{ order: Order }>(`/api/v1/orders/${order.id}/cancel`, { method: 'POST' })).order);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="rounded-xl border border-line bg-raised p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="display text-lg">{order.restaurant.name}</h3>
        <p className="font-ticket tabular-nums">{rupees(order.total)}</p>
      </header>
      <p className="text-muted">{order.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}</p>

      {order.status === 'CANCELLED' ? (
        <p className="mt-3 flex items-center gap-2 font-semibold text-mirchi">
          <CircleX aria-hidden className="size-5" /> Cancelled
        </p>
      ) : (
        <ol className="mt-4 grid gap-0" aria-label="Order progress">
          {JOURNEY.map((status, index) => (
            <Stop
              key={status}
              status={status}
              at={reached.get(status)}
              current={order.status === status && status !== 'DELIVERED'}
              last={index === JOURNEY.length - 1}
            />
          ))}
        </ol>
      )}

      {error && (
        <p role="alert" className="mt-2 text-mirchi">
          {error}
        </p>
      )}
      {order.canCancel && (
        <Button kind="danger" className="mt-3" busy={busy} onClick={cancel}>
          Cancel order
        </Button>
      )}
      <p className="mt-3 font-ticket text-sm text-muted">{order.id}</p>
    </article>
  );
}

function Stop({
  status,
  at,
  current,
  last,
}: {
  status: OrderStatus;
  at?: string;
  current: boolean;
  last: boolean;
}) {
  return (
    <li className="relative flex min-h-9 items-start gap-3" aria-current={current ? 'step' : undefined}>
      {!last && (
        <span
          aria-hidden
          className={cx('absolute top-5 bottom-0 left-[9px] w-0.5', at && !current ? 'bg-leaf' : 'bg-line')}
        />
      )}
      <span
        aria-hidden
        className={cx(
          'z-10 mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2',
          at ? 'border-leaf bg-leaf text-on-leaf' : 'border-line bg-raised',
          current && 'animate-wait border-haldi bg-haldi',
        )}
      >
        {at && !current && <Check className="size-3" strokeWidth={4} />}
      </span>
      <span className={cx('flex-1', at ? 'font-medium' : 'text-muted')}>{ORDER_STATUS_LABELS[status]}</span>
      {at && (
        <time dateTime={at} className="text-muted tabular-nums">
          {TIME.format(new Date(at))}
        </time>
      )}
    </li>
  );
}
