import { and, asc, desc, eq, ne, notInArray, sql } from 'drizzle-orm';
import type { OrderStatus } from '@/lib/domain';
import { readableId } from '@/server/core/crypto';
import { env } from '@/server/core/env';
import { AppError } from '@/server/core/errors';
import { db, type Transaction } from '@/server/db/client';
import { dishes, orderEvents, orderItems, orders, restaurants } from '@/server/db/schema';
import { findConflict } from '@/server/safety/policy';
import type { Cart } from './cart';
import { getShopper } from './profile';
import { planTimetable, reachedSteps } from './simulator';
import { matchScore, queryTerms, words } from './text-match';

type OrderRow = typeof orders.$inferSelect;

export interface Order {
  id: string;
  status: OrderStatus;
  restaurant: { id: string; name: string };
  items: { dishId: string; name: string; quantity: number; unitPrice: number; addedBy: string | null }[];
  total: number;
  etaMinutes: number;
  address: string;
  placedAt: string;
  /** When the simulated rider arrives. Null once the order is over. */
  arrivesAt: string | null;
  canCancel: boolean;
  cancelReason: string | null;
  timeline: { status: OrderStatus; at: string }[];
}

const FINAL: OrderStatus[] = ['DELIVERED', 'CANCELLED'];
const CANCELLABLE: OrderStatus[] = ['PLACED', 'ACCEPTED'];

export async function createOrder(
  tx: Transaction,
  input: { userId: string; confirmationId: string; cart: Cart; now: Date },
): Promise<string> {
  const { userId, confirmationId, cart, now } = input;
  if (!cart.restaurant || cart.etaMinutes === null) throw new Error('createOrder needs a validated cart');
  const prepMinutes = Math.max(...cart.lines.map((line) => line.prepMinutes));
  const id = readableId('ord');
  await tx.insert(orders).values({
    id,
    userId,
    confirmationId,
    restaurantId: cart.restaurant.id,
    status: 'PLACED',
    total: cart.total,
    etaMinutes: cart.etaMinutes,
    addressLine: cart.address.line,
    ...planTimetable({
      placedAt: now,
      prepMinutes,
      travelMinutes: cart.etaMinutes - prepMinutes,
      speed: env().SIMULATOR_SPEED,
    }),
  });
  await tx.insert(orderItems).values(
    cart.lines.map((line) => ({
      orderId: id,
      dishId: line.dishId,
      name: line.name,
      unitPrice: line.unitPrice,
      quantity: line.quantity,
      addedBy: line.addedBy,
    })),
  );
  await tx.insert(orderEvents).values({ orderId: id, status: 'PLACED', at: now });
  return id;
}

/** Writes down any steps the simulator has reached since the order was last looked at. */
async function advance(tx: Transaction, order: OrderRow, now: Date): Promise<OrderRow> {
  if (FINAL.includes(order.status)) return order;
  const reached = reachedSteps(order, now);
  const status = reached.at(-1)?.status ?? order.status;
  if (status === order.status) return order;
  await tx
    .insert(orderEvents)
    .values(reached.map((step) => ({ orderId: order.id, status: step.status, at: step.at })))
    .onConflictDoNothing();
  await tx.update(orders).set({ status }).where(eq(orders.id, order.id));
  return { ...order, status };
}

async function toOrder(tx: Transaction, row: OrderRow): Promise<Order> {
  const [restaurant] = await tx
    .select({ id: restaurants.id, name: restaurants.name })
    .from(restaurants)
    .where(eq(restaurants.id, row.restaurantId));
  if (!restaurant) throw new Error(`Order ${row.id} points at a missing restaurant`);
  const items = await tx
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, row.id))
    .orderBy(asc(orderItems.name));
  const events = await tx
    .select()
    .from(orderEvents)
    .where(eq(orderEvents.orderId, row.id))
    .orderBy(asc(orderEvents.at));
  return {
    id: row.id,
    status: row.status,
    restaurant,
    items: items.map(({ dishId, name, quantity, unitPrice, addedBy }) => ({
      dishId,
      name,
      quantity,
      unitPrice,
      addedBy,
    })),
    total: row.total,
    etaMinutes: row.etaMinutes,
    address: row.addressLine,
    placedAt: row.placedAt.toISOString(),
    arrivesAt: FINAL.includes(row.status) ? null : row.deliverAt.toISOString(),
    canCancel: CANCELLABLE.includes(row.status),
    cancelReason: row.cancelReason,
    timeline: events.map((event) => ({ status: event.status, at: event.at.toISOString() })),
  };
}

/** Looks an order up for its owner. Someone else's order is indistinguishable from a missing one. */
async function findOwned(tx: Transaction, userId: string, orderId: string | undefined): Promise<OrderRow> {
  const [row] = await tx
    .select()
    .from(orders)
    .where(orderId ? and(eq(orders.id, orderId), eq(orders.userId, userId)) : eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(1)
    .for('update');
  if (!row) {
    throw new AppError(
      'ORDER_NOT_FOUND',
      orderId ? `There is no order ${orderId}.` : 'There are no orders yet.',
    );
  }
  return row;
}

/** Without an id this returns the most recent order, which is what "where's my food?" means. */
export async function trackOrder(userId: string, orderId?: string, now = new Date()): Promise<Order> {
  return db().transaction(async (tx) =>
    toOrder(tx, await advance(tx, await findOwned(tx, userId, orderId), now)),
  );
}

export async function cancelOrder(
  userId: string,
  orderId: string,
  reason: string | null,
  now = new Date(),
): Promise<Order> {
  return db().transaction(async (tx) => {
    const order = await advance(tx, await findOwned(tx, userId, orderId), now);
    if (!CANCELLABLE.includes(order.status)) {
      throw new AppError(
        'ORDER_NOT_CANCELLABLE',
        order.status === 'CANCELLED'
          ? 'This order was already cancelled.'
          : `This order can no longer be cancelled because it is ${order.status.toLowerCase().replaceAll('_', ' ')}.`,
        { status: order.status },
      );
    }
    const cancelled = { status: 'CANCELLED' as const, cancelledAt: now, cancelReason: reason };
    await tx.update(orders).set(cancelled).where(eq(orders.id, order.id));
    await tx.insert(orderEvents).values({ orderId: order.id, status: 'CANCELLED', at: now });
    return toOrder(tx, { ...order, ...cancelled });
  });
}

export async function listOrders(userId: string, limit = 30, now = new Date()): Promise<Order[]> {
  return db().transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(orders)
      .where(eq(orders.userId, userId))
      .orderBy(desc(orders.placedAt))
      .limit(limit);
    const result: Order[] = [];
    for (const row of rows) result.push(await toOrder(tx, await advance(tx, row, now)));
    return result;
  });
}

export async function listActiveOrders(userId: string, now = new Date()): Promise<Order[]> {
  const active = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.userId, userId), notInArray(orders.status, FINAL)))
    .orderBy(desc(orders.placedAt))
    .limit(5);
  return Promise.all(active.map(({ id }) => trackOrder(userId, id, now)));
}

export interface Usual {
  dishId: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  price: number;
  timesOrdered: number;
  lastOrderedAt: string;
  /** False when it is closed, or no longer fits the person's profile. */
  orderable: boolean;
}

/** What someone tends to order, most frequent first, optionally at one restaurant by name. */
export async function getUsuals(userId: string, restaurantQuery?: string, limit = 5): Promise<Usual[]> {
  const { shopper } = await getShopper(userId);
  const rows = await db()
    .select({
      dish: dishes,
      restaurant: {
        id: restaurants.id,
        name: restaurants.name,
        isOpen: restaurants.isOpen,
        city: restaurants.city,
      },
      times: sql<number>`count(distinct ${orders.id})::int`,
      last: sql<string>`max(${orders.placedAt})`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .innerJoin(dishes, eq(orderItems.dishId, dishes.id))
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.userId, userId), ne(orders.status, 'CANCELLED'), sql`${orderItems.addedBy} is null`))
    .groupBy(dishes.id, restaurants.id)
    .orderBy(desc(sql`count(distinct ${orders.id})`), desc(sql`max(${orders.placedAt})`));

  const terms = restaurantQuery ? queryTerms(restaurantQuery) : [];
  return rows
    .filter(
      ({ restaurant }) =>
        terms.length === 0 ||
        matchScore(terms, { dish: [], cuisine: [], restaurant: words(restaurant.name) }).coverage >= 0.5,
    )
    .slice(0, limit)
    .map(({ dish, restaurant, times, last }) => ({
      dishId: dish.id,
      name: dish.name,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      price: dish.price,
      timesOrdered: times,
      lastOrderedAt: new Date(last).toISOString(),
      orderable:
        restaurant.isOpen && restaurant.city === shopper.city && findConflict(dish, shopper) === null,
    }));
}
