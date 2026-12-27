import { and, asc, eq, gt } from 'drizzle-orm';
import type { Diet } from '@/lib/domain';
import { randomToken, readableId, sha256 } from '@/server/core/crypto';
import { AppError } from '@/server/core/errors';
import { db } from '@/server/db/client';
import { carts, groupMembers, groupOrders, users } from '@/server/db/schema';
import { type Cart, loadCart, lockCart } from './cart';

/**
 * Friends add to one cart from a shared link, without an account. Each friend's dishes are checked against
 * that friend's own diet and allergies. Only the host can preview and place, and because every addition
 * bumps the cart version, nobody can slip a dish in after the host has said yes.
 */

const LIFETIME_MS = 3 * 60 * 60_000;
const MAX_MEMBERS = 20;

export async function openGroup(userId: string): Promise<{ code: string }> {
  return db().transaction(async (tx) => {
    const cart = await lockCart(tx, userId);
    if (!cart.restaurantId) {
      throw new AppError(
        'CART_EMPTY',
        'Add your own dish first. It decides which restaurant the group orders from.',
      );
    }
    const code = readableId('grp', 10);
    const expiresAt = new Date(Date.now() + LIFETIME_MS);
    const [existing] = await tx.select().from(groupOrders).where(eq(groupOrders.cartId, cart.id));
    if (existing && existing.expiresAt > new Date()) return { code: existing.code };
    if (existing) await tx.delete(groupOrders).where(eq(groupOrders.cartId, cart.id));
    await tx.insert(groupOrders).values({ code, cartId: cart.id, expiresAt });
    return { code };
  });
}

interface Group {
  code: string;
  cartId: string;
  hostId: string;
  hostName: string;
}

export async function findGroup(code: string): Promise<Group> {
  const [group] = await db()
    .select({
      code: groupOrders.code,
      cartId: groupOrders.cartId,
      hostId: carts.userId,
      hostName: users.name,
    })
    .from(groupOrders)
    .innerJoin(carts, eq(groupOrders.cartId, carts.id))
    .innerJoin(users, eq(carts.userId, users.id))
    .where(and(eq(groupOrders.code, code), gt(groupOrders.expiresAt, new Date())));
  if (!group) throw new AppError('GROUP_NOT_FOUND', 'This group order has ended or the link is wrong.');
  return group;
}

export async function joinGroup(
  code: string,
  input: { name: string; diet: Diet; allergens: string[] },
): Promise<{ token: string }> {
  const group = await findGroup(code);
  const token = randomToken('twm');
  await db().transaction(async (tx) => {
    await lockCart(tx, group.hostId);
    const members = await tx
      .select({ id: groupMembers.id })
      .from(groupMembers)
      .where(eq(groupMembers.cartId, group.cartId));
    if (members.length >= MAX_MEMBERS) {
      throw new AppError('QUANTITY_LIMIT_EXCEEDED', `A group order can have at most ${MAX_MEMBERS} friends.`);
    }
    await tx.insert(groupMembers).values({ ...input, cartId: group.cartId, tokenHash: sha256(token) });
  });
  return { token };
}

export async function findMember(group: Group, token: string | undefined) {
  if (!token) return null;
  const [member] = await db()
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.tokenHash, sha256(token)), eq(groupMembers.cartId, group.cartId)));
  return member ?? null;
}

export interface GroupView {
  code: string;
  hostName: string;
  members: string[];
  restaurant: { id: string; name: string } | null;
  lines: {
    dishId: string;
    name: string;
    quantity: number;
    lineTotal: number;
    addedBy: string;
    mine: boolean;
  }[];
  total: number;
}

/** What friends may see: the food, never the host's address, budget or allergies. */
export async function viewGroup(group: Group, memberId: string | null): Promise<GroupView> {
  const cart: Cart = await loadCart(group.hostId);
  const members = await db()
    .select({ name: groupMembers.name })
    .from(groupMembers)
    .where(eq(groupMembers.cartId, group.cartId))
    .orderBy(asc(groupMembers.createdAt));
  return {
    code: group.code,
    hostName: group.hostName,
    members: members.map(({ name }) => name),
    restaurant: cart.restaurant && { id: cart.restaurant.id, name: cart.restaurant.name },
    lines: cart.lines.map((line) => ({
      dishId: line.dishId,
      name: line.name,
      quantity: line.quantity,
      lineTotal: line.lineTotal,
      addedBy: line.addedBy ?? group.hostName,
      mine: memberId !== null && line.memberId === memberId,
    })),
    total: cart.total,
  };
}
