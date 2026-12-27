import { endSession } from '@/server/auth/session';
import { route } from '@/server/core/http';

export const POST = route(async () => {
  await endSession();
  return { ok: true };
});
