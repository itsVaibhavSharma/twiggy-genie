'use client';

import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, api, messageOf } from '@/lib/api';
import { rupees } from '@/lib/domain';
import type { DishRow } from '@/server/commerce/catalog';
import type { GroupView } from '@/server/commerce/group';
import { Spice, VegMark } from './food';
import { EatingFields, type EatingValue } from './profile-fields';
import { Stepper } from './ticket';
import { Button, Field, Input, Notice } from './ui';

interface GroupState {
  group: GroupView;
  me: { name: string } | null;
  menu: (Omit<DishRow, 'createdAt'> & { blockedReason: string | null })[];
}

const POLL_MS = 3000;
const MAX_EACH = 10;

export function GroupOrder({ code }: { code: string }) {
  const [state, setState] = useState<GroupState | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyDish, setBusyDish] = useState<string | null>(null);
  const path = `/api/v1/groups/${encodeURIComponent(code)}`;

  const refresh = useCallback(async () => {
    try {
      setState(await api<GroupState>(path));
    } catch (caught) {
      // A dropped connection fixes itself on the next poll. A finished group does not.
      if (caught instanceof ApiError && caught.code === 'GROUP_NOT_FOUND') setEnded(caught.message);
    }
  }, [path]);

  useEffect(() => {
    if (ended) return;
    refresh();
    const timer = setInterval(() => !document.hidden && refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh, ended]);

  const setQuantity = async (dishId: string, quantity: number) => {
    setBusyDish(dishId);
    setError(null);
    try {
      const { group } = await api<{ group: GroupView }>(`${path}/items/${dishId}`, {
        method: 'PUT',
        body: { quantity },
      });
      setState((current) => current && { ...current, group });
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusyDish(null);
    }
  };

  if (ended) {
    return (
      <Column>
        <h1 className="display text-3xl">This group order is over</h1>
        <p className="mt-3 text-lg">{ended} Ask your friend for a new link.</p>
      </Column>
    );
  }
  if (!state) {
    return (
      <Column>
        <p className="animate-wait text-lg text-muted">Opening the group order</p>
      </Column>
    );
  }

  const { group, me, menu } = state;
  if (!group.restaurant) {
    return (
      <Column>
        <h1 className="display text-3xl">{group.hostName} has ordered or emptied the cart</h1>
        <p className="mt-3 text-lg">If they start again, this page picks it up.</p>
      </Column>
    );
  }

  const mine = new Map(group.lines.filter((line) => line.mine).map((line) => [line.dishId, line.quantity]));
  return (
    <Column>
      <h1 className="display text-3xl sm:text-4xl">
        {group.hostName} is ordering from {group.restaurant.name}
      </h1>
      <p className="mt-2 text-lg text-muted">
        {me
          ? `Pick what you want, ${me.name}. ${group.hostName} places the order for everyone.`
          : `Add your own dishes. ${group.hostName} places the order for everyone.`}
      </p>

      {!me && <JoinForm path={path} onJoined={refresh} />}

      <section className="ticket mt-8 px-5 py-6" aria-label="Group cart">
        <h2 className="display text-xl">So far</h2>
        <ul className="mt-2 space-y-1">
          {group.lines.map((line) => (
            <li key={`${line.dishId}:${line.addedBy}`} className="flex justify-between gap-4">
              <span>
                {line.quantity} × {line.name}{' '}
                <span className="text-paper-muted">for {line.mine ? 'you' : line.addedBy}</span>
              </span>
              <span className="font-ticket tabular-nums">{rupees(line.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <p className="ticket-rule mt-3 flex justify-between pt-2 font-semibold">
          <span>Total</span>
          <span className="font-ticket tabular-nums">{rupees(group.total)}</span>
        </p>
      </section>

      {me && (
        <>
          {error && (
            <div className="sticky top-2 z-10 mt-4">
              <Notice>{error}</Notice>
            </div>
          )}
          <ul className="mt-6 divide-y divide-line">
            {menu
              .filter((dish) => !dish.blockedReason)
              .map((dish) => {
                const quantity = mine.get(dish.id) ?? 0;
                return (
                  <li key={dish.id} className="flex items-center gap-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2 font-semibold">
                        <VegMark type={dish.vegType} className="mt-1" />
                        {dish.name}
                      </span>
                      <span className="flex items-center gap-3 text-muted">
                        <span className="font-ticket tabular-nums">{rupees(dish.price)}</span>
                        <Spice level={dish.spiceLevel} />
                      </span>
                    </span>
                    {quantity > 0 ? (
                      <Stepper
                        quantity={quantity}
                        name={dish.name}
                        max={MAX_EACH}
                        disabled={busyDish !== null}
                        onChange={(next) => setQuantity(dish.id, next)}
                      />
                    ) : (
                      <Button
                        kind="quiet"
                        busy={busyDish === dish.id}
                        onClick={() => setQuantity(dish.id, 1)}
                        aria-label={`Add ${dish.name}`}
                      >
                        Add
                      </Button>
                    )}
                  </li>
                );
              })}
          </ul>
        </>
      )}
    </Column>
  );
}

function Column({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-2xl px-4 py-10">{children}</main>;
}

function JoinForm({ path, onJoined }: { path: string; onJoined: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [eating, setEating] = useState<EatingValue>({ diet: 'veg', allergens: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const join = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`${path}/join`, { method: 'POST', body: { name, ...eating } });
      await onJoined();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={join} className="mt-8 space-y-5 rounded-2xl border border-line bg-surface p-5">
      <Field label="Your name">
        <Input
          required
          maxLength={60}
          autoComplete="given-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <EatingFields value={eating} onChange={setEating} />
      {error && <Notice>{error}</Notice>}
      <Button type="submit" busy={busy}>
        Join the order
      </Button>
    </form>
  );
}
