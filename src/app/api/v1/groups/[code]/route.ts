import { readMemberToken } from '@/server/auth/group-cookie';
import { getMenu } from '@/server/commerce/catalog';
import { findGroup, findMember, viewGroup } from '@/server/commerce/group';
import { route } from '@/server/core/http';
import { describeConflict, findConflict } from '@/server/safety/policy';

/** Public by design: knowing the unguessable code is the invitation. */
export const GET = route<{ code: string }>(async ({ params }) => {
  const group = await findGroup(params.code);
  const member = await findMember(group, await readMemberToken(group.code));
  const view = await viewGroup(group, member?.id ?? null);
  const menu = view.restaurant ? (await getMenu(view.restaurant.id)).dishes : [];
  return {
    group: view,
    me: member && { name: member.name },
    menu: menu.map((dish) => {
      const conflict = member && findConflict(dish, member);
      return { ...dish, blockedReason: conflict ? describeConflict(dish.name, conflict) : null };
    }),
  };
});
