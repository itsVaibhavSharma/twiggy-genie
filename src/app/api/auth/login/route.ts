import { z } from 'zod';
import { startSession } from '@/server/auth/session';
import { authenticate, normaliseEmail } from '@/server/auth/users';
import { sha256 } from '@/server/core/crypto';
import { clientIp, readBody, route } from '@/server/core/http';
import { enforceRateLimit } from '@/server/core/rate-limit';

const schema = z.object({ email: z.string().max(254), password: z.string().max(200) });

export const POST = route(async ({ request }) => {
  const { email, password } = await readBody(request, schema);
  // Per account and per address, so neither guessing one password nor spraying many gets far.
  await enforceRateLimit(`login:${sha256(normaliseEmail(email))}`, 10, 900);
  await enforceRateLimit(`login-ip:${clientIp(request)}`, 100, 900);
  const user = await authenticate(email, password);
  await startSession(user.id);
  return { user };
});
