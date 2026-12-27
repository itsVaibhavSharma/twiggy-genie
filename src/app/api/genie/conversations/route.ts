import { requireUser } from '@/server/auth/session';
import { route } from '@/server/core/http';
import { listConversations } from '@/server/genie/store';

export const GET = route(async () => ({ conversations: await listConversations((await requireUser()).id) }));
