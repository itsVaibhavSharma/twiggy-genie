import { z } from 'zod';
import { nameSchema, profileSchema } from '@/server/auth/input';
import { startSession } from '@/server/auth/session';
import { createUser } from '@/server/auth/users';
import { clientIp, readBody, route } from '@/server/core/http';
import { enforceRateLimit } from '@/server/core/rate-limit';

const schema = z.object({ name: nameSchema.default('Guest'), profile: profileSchema });

/** A full account without credentials. It lives as long as its session cookie. */
export const POST = route(async ({ request }) => {
  await enforceRateLimit(`guest:${clientIp(request)}`, 60, 3600);
  const { name, profile } = await readBody(request, schema);
  const user = await createUser({ kind: 'guest', name, profile });
  await startSession(user.id);
  return Response.json({ user }, { status: 201 });
});
