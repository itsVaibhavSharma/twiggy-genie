import { z } from 'zod';
import { requireUser } from '@/server/auth/session';
import { issueToken, listTokens } from '@/server/auth/tokens';
import { readBody, route } from '@/server/core/http';
import { enforceRateLimit } from '@/server/core/rate-limit';

export const GET = route(async () => ({ tokens: await listTokens((await requireUser()).id) }));

const schema = z.object({ label: z.string().trim().min(1, 'Give the token a name.').max(60) });

export const POST = route(async ({ request }) => {
  const user = await requireUser();
  await enforceRateLimit(`tokens:${user.id}`, 20, 3600);
  const { label } = await readBody(request, schema);
  const { id, token, expiresAt } = await issueToken({ userId: user.id, kind: 'personal', label });
  return Response.json({ id, token, expiresAt }, { status: 201 });
});
