import { requireUser } from '@/server/auth/session';
import { suggestionsFor } from '@/server/context/suggestions';
import { route } from '@/server/core/http';

export const GET = route(async () => suggestionsFor((await requireUser()).id));
