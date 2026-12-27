import { and, eq } from 'drizzle-orm';
import { rupees } from '@/lib/domain';
import { readableId, sha256 } from '@/server/core/crypto';
import { AppError } from '@/server/core/errors';
import { db, type Executor } from '@/server/db/client';
import { confirmations, orders } from '@/server/db/schema';
import { type Cart, loadCart, lockCart, resetCart } from './cart';
import { createOrder, type Order, trackOrder } from './orders';

/** Orders above this amount need a second, separate yes. */
export const HIGH_VALUE_LIMIT = 2000;
export const CONFIRMATION_TTL_MS = 10 * 60_000;

/**
 * Everything the user agreed to, reduced to one hash. If any of it changes between the preview and the
 * order (a friend adds a dish, a price moves, the address is edited) the hash changes and the old
 * confirmation stops working.
 */
function fingerprint(cart: Cart): string {
  return sha256(
    JSON.stringify([
      cart.id,
      cart.version,
      cart.restaurant?.id,
      cart.address.line,
      cart.address.lat,
      cart.address.lng,
      cart.lines.map((line) => [line.dishId, line.memberId, line.quantity, line.unitPrice]),
    ]),
  );
}

/** Run at preview and again at placement, because minutes can pass and profiles can change in between. */
function assertOrderable(cart: Cart): void {
  if (!cart.restaurant || cart.lines.length === 0) {
    throw new AppError('CART_EMPTY', 'The cart is empty. Add a dish before previewing an order.');
  }
  if (!cart.restaurant.isOpen) {
    throw new AppError('RESTAURANT_CLOSED', `${cart.restaurant.name} has closed and is not taking orders.`);
  }
  if (cart.restaurant.city !== cart.address.city) {
    throw new AppError(
      'OUT_OF_DELIVERY_AREA',
      `${cart.restaurant.name} is in ${cart.restaurant.city}, but the delivery address is in ${cart.address.city}.`,
    );
  }
  const unsafe = cart.lines.filter((line) => line.problem);
  if (unsafe.length > 0) {
    throw new AppError(
      'ALLERGEN_CONFLICT',
      `The cart has food that is not safe to order. ${unsafe.map((line) => line.problem).join(' ')} Remove it first.`,
      { dish_ids: unsafe.map((line) => line.dishId) },
    );
  }
}

export interface Confirmation {
  id: string;
  expiresAt: string;
}

async function issue(
  executor: Executor,
  input: { userId: string; cart: Cart; stage: 1 | 2; now: Date },
): Promise<Confirmation> {
  const id = readableId('cnf', 20);
  const expiresAt = new Date(input.now.getTime() + CONFIRMATION_TTL_MS);
  await executor.insert(confirmations).values({
    id,
    userId: input.userId,
    fingerprint: fingerprint(input.cart),
    total: input.cart.total,
    stage: input.stage,
    expiresAt,
  });
  return { id, expiresAt: expiresAt.toISOString() };
}

export interface Preview {
  cart: Cart;
  confirmation: Confirmation;
  needsSecondConfirmation: boolean;
}

export async function previewOrder(
  userId: string,
  options: { maxTotal?: number; now?: Date } = {},
): Promise<Preview> {
  const { maxTotal, now = new Date() } = options;
  const cart = await loadCart(userId);
  assertOrderable(cart);
  if (maxTotal !== undefined && cart.total > maxTotal) {
    throw new AppError(
      'SPENDING_LIMIT_EXCEEDED',
      `The cart comes to ${rupees(cart.total)}, which is ${rupees(cart.total - maxTotal)} over the ${rupees(maxTotal)} limit for this order. Change the cart, or ask the user whether a higher limit is fine.`,
      { total: cart.total, max_total: maxTotal },
    );
  }
  return {
    cart,
    confirmation: await issue(db(), { userId, cart, stage: 1, now }),
    needsSecondConfirmation: cart.total > HIGH_VALUE_LIMIT,
  };
}

export type Placement =
  { placed: true; order: Order } | { placed: false; total: number; confirmation: Confirmation };

/**
 * The only function that creates an order.
 *
 * `highValueApproved` is set solely when the user answered a server-issued prompt out of the model's reach
 * (MCP elicitation). Everyone else goes through a second confirmation id.
 */
export async function placeOrder(input: {
  userId: string;
  confirmationId: string;
  highValueApproved?: boolean;
  now?: Date;
}): Promise<Placement> {
  const { userId, confirmationId, highValueApproved = false, now = new Date() } = input;

  const outcome = await db().transaction(async (tx) => {
    // Locking the cart first means two simultaneous calls run one after the other.
    const lockedCart = await lockCart(tx, userId);
    const [confirmation] = await tx
      .select()
      .from(confirmations)
      .where(and(eq(confirmations.id, confirmationId), eq(confirmations.userId, userId)))
      .for('update');

    if (!confirmation) {
      throw new AppError(
        'CONFIRMATION_INVALID',
        'That confirmation id is not valid. Call preview_order, show the user the result, and wait for a yes.',
      );
    }
    if (confirmation.consumedAt) {
      const [order] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.confirmationId, confirmationId));
      throw new AppError(
        'CONFIRMATION_ALREADY_USED',
        order
          ? `That confirmation was already used for order ${order.id}. Nothing new was ordered.`
          : 'That confirmation was already used. Use the newer confirmation id once the user has agreed again.',
        order ? { order_id: order.id } : {},
      );
    }
    if (confirmation.expiresAt <= now) {
      throw new AppError(
        'CONFIRMATION_EXPIRED',
        'That confirmation has expired. Call preview_order again and show the user the current total.',
      );
    }

    const cart = await loadCart(userId, tx);
    assertOrderable(cart);
    if (fingerprint(cart) !== confirmation.fingerprint) {
      throw new AppError(
        'CART_CHANGED',
        'The cart, price or address changed after the user confirmed. Preview the order again.',
      );
    }

    await tx.update(confirmations).set({ consumedAt: now }).where(eq(confirmations.id, confirmationId));

    if (cart.total > HIGH_VALUE_LIMIT && confirmation.stage === 1 && !highValueApproved) {
      return {
        placed: false as const,
        total: cart.total,
        confirmation: await issue(tx, { userId, cart, stage: 2, now }),
      };
    }

    const orderId = await createOrder(tx, { userId, confirmationId, cart, now });
    await resetCart(tx, lockedCart.id);
    return { placed: true as const, orderId };
  });

  return outcome.placed ? { placed: true, order: await trackOrder(userId, outcome.orderId, now) } : outcome;
}

/** The total a confirmation still stands for, or null if it was used, expired or no longer matches the cart. */
export async function liveConfirmation(userId: string, id: string, cart: Cart): Promise<number | null> {
  const [row] = await db()
    .select()
    .from(confirmations)
    .where(and(eq(confirmations.id, id), eq(confirmations.userId, userId)));
  const live = row && !row.consumedAt && row.expiresAt > new Date() && row.fingerprint === fingerprint(cart);
  return live ? row.total : null;
}

/** Whether placing with this confirmation will need the second yes. Lets MCP ask before committing. */
export async function awaitsHighValueApproval(
  userId: string,
  confirmationId: string,
): Promise<number | null> {
  const [row] = await db()
    .select()
    .from(confirmations)
    .where(and(eq(confirmations.id, confirmationId), eq(confirmations.userId, userId)));
  const pending = row && !row.consumedAt && row.stage === 1 && row.expiresAt > new Date();
  return pending && row.total > HIGH_VALUE_LIMIT ? row.total : null;
}
