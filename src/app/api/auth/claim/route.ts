import { z } from 'zod';
import { emailSchema, nameSchema, passwordSchema } from '@/server/auth/input';
import { requireUser } from '@/server/auth/session';
import { claimGuest } from '@/server/auth/users';
import { clientIp, readBody, route } from '@/server/core/http';
import { enforceRateLimit } from '@/server/core/rate-limit';

const schema = z.object({ name: nameSchema, email: emailSchema, password: passwordSchema });

export const POST = route(async ({ request }) => {
  const user = await requireUser();
  await enforceRateLimit(`signup:${clientIp(request)}`, 30, 3600);
  return { user: await claimGuest(user.id, await readBody(request, schema)) };
});
