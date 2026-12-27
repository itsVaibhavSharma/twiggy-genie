import { requireUser } from '@/server/auth/session';
import { route } from '@/server/core/http';
import { listGuardrailEvents } from '@/server/safety/events';

export const GET = route(async () => ({ events: await listGuardrailEvents((await requireUser()).id) }));
