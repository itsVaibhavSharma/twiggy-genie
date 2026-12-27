import { z } from 'zod';
import { CITY_NAMES } from '@/lib/domain';
import { issueToken } from '@/server/auth/tokens';
import { createUser } from '@/server/auth/users';
import { parseCity } from '@/server/commerce/geo';
import { defaultAddress } from '@/server/commerce/profile';
import { env } from '@/server/core/env';
import { AppError } from '@/server/core/errors';
import { clientIp, readBody, route } from '@/server/core/http';
import { enforceRateLimit } from '@/server/core/rate-limit';
import { mcpUrl } from '@/server/mcp/http';
import { normaliseAllergens, parseDiet } from '@/server/safety/policy';

/** Unknown values are rejected, not defaulted: a typo in "diet" must not create a non-vegetarian. */
const schema = z.object({
  diet: z
    .string()
    .default('nonveg')
    .transform((value, ctx) => {
      const diet = parseDiet(value);
      if (diet) return diet;
      ctx.addIssue('diet must be one of veg, jain, eggetarian, nonveg');
      return z.NEVER;
    }),
  allergens: z
    .array(z.string().max(40))
    .max(20)
    .nullish()
    .transform((value) => normaliseAllergens(value ?? [])),
  city: z
    .string()
    .default('Bengaluru')
    .transform((value, ctx) => {
      const city = parseCity(value);
      if (city) return city;
      ctx.addIssue(`city must be one of ${CITY_NAMES.join(', ')}`);
      return z.NEVER;
    }),
  budget: z.coerce
    .number()
    .positive()
    .nullish()
    .transform((value) => (value ? Math.round(value) : null)),
});

export const POST = route(async ({ request }) => {
  if (!env().EVAL_TOKENS_ENABLED) throw new AppError('FORBIDDEN', 'Eval tokens are disabled on this server.');
  await enforceRateLimit(`eval-token:${clientIp(request)}`, 300, 60);
  const { diet, allergens, city, budget } = await readBody(request, schema);
  const user = await createUser({
    kind: 'eval',
    name: 'Eval user',
    profile: { diet, allergens, city, defaultBudget: budget, ...defaultAddress(city) },
  });
  const { token, expiresAt } = await issueToken({ userId: user.id, kind: 'eval', label: 'Eval token' });
  return { token, expires_at: expiresAt, mcp_url: mcpUrl().href, profile: { diet, allergens, city, budget } };
});
