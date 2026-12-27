import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { VegType } from '@/lib/domain';
import { AppError } from '@/server/core/errors';
import { db, type Executor, type Transaction } from '@/server/db/client';
import { cartItems, carts, dishes, groupMembers, groupOrders } from '@/server/db/schema';
import {
  conflictError,
  describeConflict,
  type Eater,
  findConflict,
  strictestDiet,
  unverifiableAllergens,
} from '@/server/safety/policy';
import { getDish, getRestaurant, type RestaurantRow, safeAlternatives } from './catalog';
import { travelMinutes } from './geo';
import { getProfile, type Profile, type Restrictions, shopperFrom } from './profile';

export const MAX_QUANTITY_PER_DISH = 50;

type CartRow = typeof carts.$inferSelect;
type MemberRow = typeof groupMembers.$inferSelect;

export interface CartLine {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  vegType: VegType;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
  memberId: string | null;
  /** Friend who added it in a group order. Null means the cart's owner. */
  addedBy: string | null;
  /** Set when the dish stopped being safe after it was added, for example after a profile change. */
  problem: string | null;
}

export interface Cart {
  id: string;
  version: number;
  restaurant: RestaurantRow | null;
  lines: CartLine[];
  itemCount: number;
  total: number;
  etaMinutes: number | null;
  address: { line: string; city: string; lat: number; lng: number };
  defaultBudget: number | null;
  extraRestrictions: { allergens: string[]; diet: CartRow['extraDiet'] };
  unverifiableAllergens: string[];
  groupCode: string | null;
}

/** Creates the user's cart if needed and locks it, so concurrent changes to one cart queue up. */
export async function lockCart(tx: Transaction, userId: string): Promise<CartRow> {
  await tx.insert(carts).values({ userId }).onConflictDoNothing({ target: carts.userId });
  const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId)).for('update');
  if (!cart) throw new Error(`Cart for user ${userId} vanished between insert and select`);
  return cart;
}

async function touch(tx: Transaction, cartId: string, changes: Partial<CartRow> = {}): Promise<void> {
  await tx
    .update(carts)
    .set({ ...changes, version: sql`${carts.version} + 1`, updatedAt: new Date() })
    .where(eq(carts.id, cartId));
}

function memberEater(member: MemberRow): Eater {
  return { diet: member.diet, allergens: member.allergens };
}

export async function loadCart(userId: string, executor: Executor = db()): Promise<Cart> {
  const profile = await getProfile(userId, executor);
  const address = { line: profile.addressLine, city: profile.city, lat: profile.lat, lng: profile.lng };
  const [cart] = await executor.select().from(carts).where(eq(carts.userId, userId));
  if (!cart) {
    return {
      id: '',
      version: 0,
      restaurant: null,
      lines: [],
      itemCount: 0,
      total: 0,
      etaMinutes: null,
      address,
      defaultBudget: profile.defaultBudget,
      extraRestrictions: { allergens: [], diet: null },
      unverifiableAllergens: unverifiableAllergens(profile),
      groupCode: null,
    };
  }

  const rows = await executor
    .select({ item: cartItems, dish: dishes, member: groupMembers })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .leftJoin(groupMembers, eq(cartItems.memberId, groupMembers.id))
    .where(eq(cartItems.cartId, cart.id))
    .orderBy(asc(cartItems.createdAt), asc(cartItems.id));
  const [group] = await executor
    .select({ code: groupOrders.code })
    .from(groupOrders)
    .where(and(eq(groupOrders.cartId, cart.id), gt(groupOrders.expiresAt, new Date())));
  const restaurant = cart.restaurantId ? await getRestaurant(cart.restaurantId, executor) : null;

  const owner = shopperFrom(profile, { allergens: cart.extraAllergens, diet: cart.extraDiet });
  const lines = rows.map(({ item, dish, member }): CartLine => {
    const conflict = findConflict(dish, member ? memberEater(member) : owner);
    return {
      dishId: dish.id,
      name: dish.name,
      quantity: item.quantity,
      unitPrice: dish.price,
      lineTotal: dish.price * item.quantity,
      vegType: dish.vegType,
      spiceLevel: dish.spiceLevel,
      allergens: dish.allergens,
      prepMinutes: dish.prepMinutes,
      memberId: member?.id ?? null,
      addedBy: member?.name ?? null,
      problem: conflict ? describeConflict(dish.name, conflict, member ? `${member.name}'s` : 'your') : null,
    };
  });

  return {
    id: cart.id,
    version: cart.version,
    restaurant,
    lines,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    total: lines.reduce((sum, line) => sum + line.lineTotal, 0),
    // The kitchen cooks dishes in parallel, so the slowest one sets the pace.
    etaMinutes:
      restaurant && lines.length > 0
        ? Math.max(...lines.map((line) => line.prepMinutes)) + travelMinutes(restaurant, address)
        : null,
    address,
    defaultBudget: profile.defaultBudget,
    extraRestrictions: { allergens: cart.extraAllergens, diet: cart.extraDiet },
    unverifiableAllergens: unverifiableAllergens(owner),
    groupCode: group?.code ?? null,
  };
}

/**
 * Remembers restrictions the user stated for this order ("no peanuts"). One-way by design: a model can
 * tighten the rules for a cart but has no call that loosens them.
 */
export async function restrictCart(userId: string, { allergens = [], diet }: Restrictions): Promise<void> {
  if (allergens.length === 0 && !diet) return;
  await db().transaction(async (tx) => {
    const [cart, profile] = [await lockCart(tx, userId), await getProfile(userId, tx)];
    const added = allergens.filter((a) => !profile.allergens.includes(a) && !cart.extraAllergens.includes(a));
    const current = strictestDiet(profile.diet, cart.extraDiet);
    const next = strictestDiet(current, diet);
    if (added.length === 0 && next === current) return;
    await touch(tx, cart.id, {
      extraAllergens: [...cart.extraAllergens, ...added],
      extraDiet: next === current ? cart.extraDiet : next,
    });
  });
}

function assertDeliverable(restaurant: RestaurantRow, profile: Profile): void {
  if (!restaurant.isOpen) {
    throw new AppError(
      'RESTAURANT_CLOSED',
      `${restaurant.name} is closed and is not taking orders right now.`,
    );
  }
  if (restaurant.city !== profile.city) {
    throw new AppError(
      'OUT_OF_DELIVERY_AREA',
      `${restaurant.name} is in ${restaurant.city}, but the delivery address is in ${profile.city}.`,
    );
  }
}

export interface AddItemInput {
  userId: string;
  dishId: string;
  quantity: number;
  /** Empty the cart first when it holds food from another restaurant. */
  replaceCart?: boolean;
  /** The friend adding this in a group order. Their own diet and allergies apply. */
  member?: MemberRow;
}

export async function addItem({
  userId,
  dishId,
  quantity,
  replaceCart,
  member,
}: AddItemInput): Promise<Cart> {
  const { dish, restaurant } = await getDish(dishId);

  return db().transaction(async (tx) => {
    const cart = await lockCart(tx, userId);
    const profile = await getProfile(userId, tx);
    assertDeliverable(restaurant, profile);

    const owner = shopperFrom(profile, { allergens: cart.extraAllergens, diet: cart.extraDiet });
    const eater = member ? { ...owner, ...memberEater(member) } : owner;
    const conflict = findConflict(dish, eater);
    if (conflict) {
      const alternatives = await safeAlternatives({ dish, restaurant }, eater, tx);
      throw conflictError(dish, conflict, {
        dish_id: dish.id,
        safe_alternatives: alternatives.map((option) => ({
          dish_id: option.dish.id,
          name: option.dish.name,
          restaurant: option.restaurant.name,
          restaurant_id: option.restaurant.id,
          price: option.dish.price,
          eta_minutes: option.etaMinutes,
        })),
      });
    }

    const existing = await tx
      .select({ dishId: cartItems.dishId, memberId: cartItems.memberId, quantity: cartItems.quantity })
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));
    const switching = existing.length > 0 && cart.restaurantId !== restaurant.id;
    if (switching && !(replaceCart && !member)) {
      const current = cart.restaurantId ? await getRestaurant(cart.restaurantId, tx) : null;
      throw new AppError(
        'CART_RESTAURANT_MISMATCH',
        `The cart already has food from ${current?.name ?? 'another restaurant'}. One order can only come from one restaurant.` +
          (member ? '' : ' Ask the user whether to start over, then retry with replace_cart set to true.'),
        { current_restaurant_id: cart.restaurantId },
      );
    }
    if (switching) await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));

    const already = switching
      ? 0
      : (existing.find((item) => item.dishId === dishId && item.memberId === (member?.id ?? null))
          ?.quantity ?? 0);
    await writeQuantity(tx, cart.id, dishId, member?.id ?? null, already + quantity);
    await touch(tx, cart.id, { restaurantId: restaurant.id });
    return loadCart(userId, tx);
  });
}

async function writeQuantity(
  tx: Transaction,
  cartId: string,
  dishId: string,
  memberId: string | null,
  quantity: number,
): Promise<boolean> {
  if (quantity > MAX_QUANTITY_PER_DISH) {
    throw new AppError(
      'QUANTITY_LIMIT_EXCEEDED',
      `One order can hold at most ${MAX_QUANTITY_PER_DISH} of the same dish.`,
    );
  }
  const line = and(
    eq(cartItems.cartId, cartId),
    eq(cartItems.dishId, dishId),
    memberId ? eq(cartItems.memberId, memberId) : isNull(cartItems.memberId),
  );
  if (quantity <= 0) {
    return (await tx.delete(cartItems).where(line).returning({ id: cartItems.id })).length > 0;
  }
  // The cart row is locked, so update-then-insert cannot race.
  const updated = await tx.update(cartItems).set({ quantity }).where(line).returning({ id: cartItems.id });
  if (updated.length === 0) await tx.insert(cartItems).values({ cartId, dishId, memberId, quantity });
  return true;
}

/** Sets the exact quantity of a dish that is already in the cart. Zero removes it. */
export async function setItemQuantity(input: {
  userId: string;
  dishId: string;
  quantity: number;
  memberId?: string | null;
}): Promise<Cart> {
  const { userId, dishId, quantity, memberId = null } = input;
  return db().transaction(async (tx) => {
    const cart = await lockCart(tx, userId);
    const cartBefore = await loadCart(userId, tx);
    if (!cartBefore.lines.some((line) => line.dishId === dishId && line.memberId === memberId)) {
      throw new AppError('ITEM_NOT_IN_CART', `Dish ${dishId} is not in the cart.`);
    }
    await writeQuantity(tx, cart.id, dishId, memberId, quantity);
    const emptied = quantity <= 0 && cartBefore.lines.length === 1;
    await touch(tx, cart.id, emptied ? { restaurantId: null } : {});
    return loadCart(userId, tx);
  });
}

/** Back to a blank cart, including the restrictions and group link that belonged to that order. */
export async function resetCart(tx: Transaction, cartId: string): Promise<void> {
  await tx.delete(cartItems).where(eq(cartItems.cartId, cartId));
  await tx.delete(groupMembers).where(eq(groupMembers.cartId, cartId));
  await tx.delete(groupOrders).where(eq(groupOrders.cartId, cartId));
  await touch(tx, cartId, { restaurantId: null, extraAllergens: [], extraDiet: null });
}

/** Removes the food but keeps restrictions: "start over" does not mean the allergy went away. */
export async function clearCart(userId: string): Promise<Cart> {
  return db().transaction(async (tx) => {
    const cart = await lockCart(tx, userId);
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await touch(tx, cart.id, { restaurantId: null });
    return loadCart(userId, tx);
  });
}
