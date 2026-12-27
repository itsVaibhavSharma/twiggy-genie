import { z } from 'zod';
import { readMemberToken } from '@/server/auth/group-cookie';
import { addItem, setItemQuantity } from '@/server/commerce/cart';
import { findGroup, findMember, viewGroup } from '@/server/commerce/group';
import { AppError } from '@/server/core/errors';
import { readBody, route } from '@/server/core/http';

const schema = z.object({ quantity: z.number().int().min(0).max(10) });

/** Sets how many of a dish this friend wants. Friends can only ever touch their own lines. */
export const PUT = route<{ code: string; dishId: string }>(async ({ request, params }) => {
  const group = await findGroup(params.code);
  const member = await findMember(group, await readMemberToken(group.code));
  if (!member) throw new AppError('UNAUTHENTICATED', 'Join the group order first.');
  const { quantity } = await readBody(request, schema);

  const mine = (await viewGroup(group, member.id)).lines.find(
    (line) => line.mine && line.dishId === params.dishId,
  );
  if (mine) {
    await setItemQuantity({ userId: group.hostId, dishId: params.dishId, quantity, memberId: member.id });
  } else if (quantity > 0) {
    await addItem({ userId: group.hostId, dishId: params.dishId, quantity, member });
  }
  return { group: await viewGroup(group, member.id) };
});
