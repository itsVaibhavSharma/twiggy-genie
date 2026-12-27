import { menuFor } from '@/server/commerce/menu';
import { requireCaller, route } from '@/server/core/http';

export const GET = route<{ id: string }>(async ({ request, params }) =>
  menuFor((await requireCaller(request)).id, params.id),
);
