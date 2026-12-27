import { z } from 'zod';
import { DIETS } from '@/lib/domain';
import { writeMemberToken } from '@/server/auth/group-cookie';
import { nameSchema } from '@/server/auth/input';
import { joinGroup } from '@/server/commerce/group';
import { clientIp, readBody, route } from '@/server/core/http';
import { enforceRateLimit } from '@/server/core/rate-limit';
import { normaliseAllergens } from '@/server/safety/policy';

const schema = z.object({
  name: nameSchema,
  diet: z.enum(DIETS),
  allergens: z.array(z.string().max(40)).max(20).transform(normaliseAllergens),
});

export const POST = route<{ code: string }>(async ({ request, params }) => {
  await enforceRateLimit(`group-join:${clientIp(request)}`, 60, 3600);
  const { token } = await joinGroup(params.code, await readBody(request, schema));
  await writeMemberToken(params.code, token);
  return Response.json({ ok: true }, { status: 201 });
});
