import { z } from 'zod';
import { disconnectClient } from '@/server/auth/oauth';
import { requireUser } from '@/server/auth/session';
import { revokeToken } from '@/server/auth/tokens';
import { route } from '@/server/core/http';

export const DELETE = route<{ id: string }>(async ({ params }) => {
  const user = await requireUser();
  if (z.uuid().safeParse(params.id).success) {
    const revoked = await revokeToken(user.id, params.id);
    if (revoked?.clientId) await disconnectClient(user.id, revoked.clientId);
  }
  return { ok: true };
});
