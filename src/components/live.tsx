'use client';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ORDER_STATUS_LABELS } from '@/lib/domain';
import type { Cart } from '@/server/commerce/cart';
import type { Order } from '@/server/commerce/orders';

interface Live {
  cart: Cart | null;
  orders: ReadonlyMap<string, Order>;
  /** Shows a change at once instead of waiting for the server to echo it. */
  setCart: (cart: Cart) => void;
  setOrder: (order: Order) => void;
  notify: (message: string) => void;
}

const LiveContext = createContext<Live | null>(null);

export function useLive(): Live {
  const live = useContext(LiveContext);
  if (!live) throw new Error('useLive needs a LiveProvider above it');
  return live;
}

const TOAST_MS = 6000;

/** One event stream per tab feeds the cart ticket, the order cards in chat and the notifications. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const [cart, setCartState] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<ReadonlyMap<string, Order>>(new Map());
  const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);
  const nextId = useRef(0);
  const known = useRef(new Map<string, Order['status']>());

  const notify = useCallback((message: string) => {
    const id = nextId.current++;
    setToasts((current) => [...current.slice(-2), { id, message }]);
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), TOAST_MS);
  }, []);

  /** Responses can overtake each other. The higher version is always the newer cart. */
  const setCart = useCallback((next: Cart) => {
    setCartState((current) =>
      current && current.id === next.id && current.version > next.version ? current : next,
    );
  }, []);

  const setOrder = useCallback((order: Order) => {
    known.current.set(order.id, order.status);
    setOrders((current) => new Map(current).set(order.id, order));
  }, []);

  useEffect(() => {
    const source = new EventSource('/api/v1/live');
    source.addEventListener('cart', (event) => setCart(JSON.parse(event.data)));
    source.addEventListener('order', (event) => {
      const order: Order = JSON.parse(event.data);
      const before = known.current.get(order.id);
      // The first sighting of an order is not news.
      if (before && before !== order.status) {
        notify(`${order.restaurant.name}: ${ORDER_STATUS_LABELS[order.status].toLowerCase()}`);
      }
      setOrder(order);
    });
    return () => source.close();
  }, [notify, setCart, setOrder]);

  const value = useMemo(
    () => ({ cart, orders, setCart, setOrder, notify }),
    [cart, orders, setCart, setOrder, notify],
  );

  return (
    <LiveContext value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 top-4 z-50 flex flex-col items-center gap-2"
      >
        {toasts.map((toast) => (
          <p
            key={toast.id}
            className="animate-print rounded-lg bg-leaf-deep px-4 py-2.5 font-medium text-on-leaf shadow-lg"
          >
            {toast.message}
          </p>
        ))}
      </div>
    </LiveContext>
  );
}
