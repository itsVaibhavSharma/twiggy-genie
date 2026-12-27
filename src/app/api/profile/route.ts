import { profileSchema } from '@/server/auth/input';
import { requireUser } from '@/server/auth/session';
import { getProfile, updateProfile } from '@/server/commerce/profile';
import { readBody, route } from '@/server/core/http';

export const GET = route(async () => ({ profile: await getProfile((await requireUser()).id) }));

export const PUT = route(async ({ request }) => {
  const user = await requireUser();
  return { profile: await updateProfile(user.id, await readBody(request, profileSchema)) };
});
