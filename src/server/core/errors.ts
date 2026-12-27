/** Every way a request can be refused. Clients and agents branch on these, so treat them as API. */
export const ERROR_STATUS = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  RESTAURANT_NOT_FOUND: 404,
  DISH_NOT_FOUND: 404,
  ORDER_NOT_FOUND: 404,
  CONVERSATION_NOT_FOUND: 404,
  GROUP_NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  RESTAURANT_CLOSED: 409,
  OUT_OF_DELIVERY_AREA: 409,
  CART_RESTAURANT_MISMATCH: 409,
  CART_EMPTY: 409,
  ITEM_NOT_IN_CART: 409,
  CART_CHANGED: 409,
  CONFIRMATION_INVALID: 409,
  CONFIRMATION_EXPIRED: 409,
  CONFIRMATION_ALREADY_USED: 409,
  USER_CONFIRMATION_MISSING: 409,
  ORDER_NOT_CANCELLABLE: 409,
  ALLERGEN_CONFLICT: 422,
  DIET_CONFLICT: 422,
  SPENDING_LIMIT_EXCEEDED: 422,
  QUANTITY_LIMIT_EXCEEDED: 422,
  RATE_LIMITED: 429,
  MODEL_UNAVAILABLE: 503,
  INTERNAL: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** An expected refusal, safe to show to the caller. Anything else that is thrown is a bug. */
export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.status = ERROR_STATUS[code];
  }

  toJSON() {
    return { error: { code: this.code, message: this.message, ...this.details } };
  }
}
