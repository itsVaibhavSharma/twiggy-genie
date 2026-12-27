import { z } from 'zod';
import { readBody, requireCaller, route } from '@/server/core/http';
import { enforceRateLimit } from '@/server/core/rate-limit';
import { runTurn } from '@/server/genie/agent';

export const maxDuration = 120;

const schema = z.object({
  conversationId: z.uuid(),
  text: z
    .string()
    .trim()
    .min(1, 'Type a message first.')
    .max(1000, 'Please keep messages under 1,000 characters.'),
});

export const POST = route(async ({ request }) => {
  const caller = await requireCaller(request);
  await enforceRateLimit(`chat:${caller.id}`, 20, 60);
  const { conversationId, text } = await readBody(request, schema);
  return runTurn({ userId: caller.id, conversationId, text, signal: request.signal });
});
