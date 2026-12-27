import { z } from 'zod';
import { CUISINES } from '@/lib/domain';
import { search } from '@/server/commerce/catalog';
import { getShopper } from '@/server/commerce/profile';
import { readQuery, requireCaller, route } from '@/server/core/http';

const number = z.coerce.number().min(0);
const schema = z.object({
  query: z.string().max(200).optional(),
  cuisine: z.enum(CUISINES).optional(),
  vegOnly: z.stringbool().optional(),
  maxPrice: number.optional(),
  minRating: number.max(5).optional(),
  maxEtaMinutes: number.optional(),
  minSpice: number.max(5).optional(),
  maxSpice: number.max(5).optional(),
  includeClosed: z.stringbool().optional(),
  sortBy: z.enum(['relevance', 'price', 'rating', 'eta']).optional(),
  limit: number.int().min(1).max(40).optional(),
});

export const GET = route(async ({ request }) => {
  const caller = await requireCaller(request);
  const filters = readQuery(request, schema);
  const { shopper } = await getShopper(caller.id);
  return search(filters, shopper);
});
