import type { ToolOutcome } from '@/lib/tool-outcome';

const idsIn = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap((dish) => (typeof dish?.dish_id === 'string' ? [dish.dish_id] : []))
    : [];

/**
 * Tracks, within one turn, which dishes came up only as a replacement for what the user asked for. The
 * user has not seen those yet, so they may be offered but not added: "I want prawn curry" is not a request
 * for mutton biryani, however safe it is.
 */
export class Substitutes {
  private readonly offered = new Set<string>();
  private readonly found = new Set<string>();

  learn(outcome: ToolOutcome): void {
    if (!outcome.ok) {
      for (const id of idsIn(outcome.error.safe_alternatives)) this.offered.add(id);
      return;
    }
    const { no_results, restaurants, dishes } = outcome.data;
    for (const id of idsIn((no_results as { alternatives?: unknown } | undefined)?.alternatives)) {
      this.offered.add(id);
    }
    for (const id of idsIn(dishes)) this.found.add(id);
    if (Array.isArray(restaurants)) {
      for (const id of restaurants.flatMap((restaurant) => idsIn(restaurant.dishes))) this.found.add(id);
    }
  }

  has(dishId: unknown): boolean {
    return typeof dishId === 'string' && this.offered.has(dishId) && !this.found.has(dishId);
  }
}
