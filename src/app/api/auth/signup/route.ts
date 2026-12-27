import { z } from 'zod';
import { emailSchema, nameSchema, passwordSchema, profileSchema } from '@/server/auth/input';
import { startSession } from '@/server/auth/session';
import { createUser } from '@/server/auth/users';
import { clientIp, readBody, route } from '@/server/core/http';
import { enforceRateLimit } from '@/server/core/rate-limit';

const schema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  profile: profileSchema,
});

export const POST = route(async ({ request }) => {
  await enforceRateLimit(`signup:${clientIp(request)}`, 30, 3600);
  const { name, email, password, profile } = await readBody(request, schema);
  const user = await createUser({ kind: 'member', name, profile, credentials: { email, password } });
  await startSession(user.id);
  return Response.json({ user }, { status: 201 });
});
