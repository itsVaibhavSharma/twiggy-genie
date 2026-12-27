import { openGroup } from '@/server/commerce/group';
import { env } from '@/server/core/env';
import { requireCaller, route } from '@/server/core/http';

export const POST = route(async ({ request }) => {
  const { code } = await openGroup((await requireCaller(request)).id);
  return Response.json({ code, url: new URL(`/g/${code}`, env().APP_URL).href }, { status: 201 });
});
