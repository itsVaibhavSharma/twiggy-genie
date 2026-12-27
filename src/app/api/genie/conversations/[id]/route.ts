import { requireUser } from '@/server/auth/session';
import { route } from '@/server/core/http';
import { deleteConversation, loadMessages } from '@/server/genie/store';

export const GET = route<{ id: string }>(async ({ params }) => ({
  messages: await loadMessages((await requireUser()).id, params.id),
}));

export const DELETE = route<{ id: string }>(async ({ params }) => {
  await deleteConversation((await requireUser()).id, params.id);
  return { ok: true };
});
