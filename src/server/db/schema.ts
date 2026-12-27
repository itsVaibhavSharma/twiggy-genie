import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { StoredMessage } from '@/lib/chat-types';
import type { ConversationConstraints } from '@/server/genie/constraints';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const instant = (name: string) => timestamp(name, { withTimezone: true });

export const dietEnum = pgEnum('diet', ['veg', 'jain', 'eggetarian', 'nonveg']);
export const vegTypeEnum = pgEnum('veg_type', ['veg', 'egg', 'nonveg']);
export const orderStatusEnum = pgEnum('order_status', [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
]);

// --- Identity ---------------------------------------------------------------

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Null for guest and eval users, who cannot log in with a password. */
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  kind: text('kind', { enum: ['member', 'guest', 'eval'] }).notNull(),
  createdAt: createdAt(),
});

export const profiles = pgTable('profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  diet: dietEnum('diet').notNull(),
  allergens: text('allergens').array().notNull().default(sql`'{}'::text[]`),
  defaultBudget: integer('default_budget'),
  city: text('city').notNull(),
  addressLine: text('address_line').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: instant('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const accessTokens = pgTable(
  'access_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['personal', 'eval', 'genie', 'oauth'] }).notNull(),
    label: text('label').notNull(),
    clientId: text('client_id'),
    expiresAt: instant('expires_at').notNull(),
    lastUsedAt: instant('last_used_at'),
    createdAt: createdAt(),
  },
  (t) => [index('access_tokens_user_idx').on(t.userId), index('access_tokens_expiry_idx').on(t.expiresAt)],
);

// --- OAuth 2.1, so hosted assistants can connect without pasting a token ------

export const oauthClients = pgTable('oauth_clients', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  redirectUris: text('redirect_uris').array().notNull(),
  createdAt: createdAt(),
});

export const oauthCodes = pgTable('oauth_codes', {
  codeHash: text('code_hash').primaryKey(),
  clientId: text('client_id')
    .notNull()
    .references(() => oauthClients.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  redirectUri: text('redirect_uri').notNull(),
  codeChallenge: text('code_challenge').notNull(),
  expiresAt: instant('expires_at').notNull(),
});

export const oauthRefreshTokens = pgTable(
  'oauth_refresh_tokens',
  {
    tokenHash: text('token_hash').primaryKey(),
    /** All tokens descended from one consent. Replaying a rotated token revokes the family. */
    familyId: uuid('family_id').notNull(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClients.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: instant('expires_at').notNull(),
    rotatedAt: instant('rotated_at'),
  },
  (t) => [index('oauth_refresh_family_idx').on(t.familyId)],
);

// --- Catalogue ----------------------------------------------------------------

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    city: text('city').notNull(),
    cuisine: text('cuisine').notNull(),
    /** Exactly as supplied. Untrusted: never leaves the database. */
    descriptionRaw: text('description_raw').notNull(),
    /** What is left after the injection filter. The only version any client or model sees. */
    description: text('description').notNull(),
    descriptionFlagged: boolean('description_flagged').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    rating: real('rating').notNull(),
    openHours: text('open_hours').notNull(),
    isOpen: boolean('is_open').notNull(),
    priceBand: integer('price_band').notNull(),
  },
  (t) => [index('restaurants_city_idx').on(t.city, t.isOpen)],
);

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    vegType: vegTypeEnum('veg_type').notNull(),
    jainFriendly: boolean('jain_friendly').notNull(),
    spiceLevel: integer('spice_level').notNull(),
    allergens: text('allergens').array().notNull(),
    price: integer('price').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    rating: real('rating').notNull(),
  },
  (t) => [
    index('dishes_restaurant_idx').on(t.restaurantId),
    check('dishes_price_positive', sql`${t.price} > 0`),
    check('dishes_spice_range', sql`${t.spiceLevel} between 0 and 5`),
  ],
);

// --- Carts --------------------------------------------------------------------

export const carts = pgTable('carts', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** One live cart per user. Placing an order empties it. */
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  restaurantId: text('restaurant_id').references(() => restaurants.id),
  /** Bumped on every change, which is what invalidates an outstanding confirmation. */
  version: integer('version').notNull().default(0),
  /** Restrictions stated for this order on top of the profile. They can be added, never removed. */
  extraAllergens: text('extra_allergens').array().notNull().default(sql`'{}'::text[]`),
  extraDiet: dietEnum('extra_diet'),
  updatedAt: instant('updated_at').notNull().defaultNow(),
});

export const groupOrders = pgTable('group_orders', {
  code: text('code').primaryKey(),
  cartId: uuid('cart_id')
    .notNull()
    .unique()
    .references(() => carts.id, { onDelete: 'cascade' }),
  expiresAt: instant('expires_at').notNull(),
  createdAt: createdAt(),
});

export const groupMembers = pgTable(
  'group_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    name: text('name').notNull(),
    diet: dietEnum('diet').notNull(),
    allergens: text('allergens').array().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('group_members_cart_idx').on(t.cartId)],
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'cascade' }),
    /** The friend who added it to a group order. Null for the cart's owner. */
    memberId: uuid('member_id').references(() => groupMembers.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('cart_items_owner_dish_idx').on(t.cartId, t.dishId).where(sql`${t.memberId} is null`),
    uniqueIndex('cart_items_member_dish_idx')
      .on(t.cartId, t.dishId, t.memberId)
      .where(sql`${t.memberId} is not null`),
    check('cart_items_quantity_positive', sql`${t.quantity} > 0`),
  ],
);

// --- Checkout and orders --------------------------------------------------------

export const confirmations = pgTable(
  'confirmations',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Hash of everything the user was shown: items, prices, total, address. */
    fingerprint: text('fingerprint').notNull(),
    total: integer('total').notNull(),
    /** 1 comes from preview_order. 2 is issued only when an order is above the high-value limit. */
    stage: integer('stage').notNull(),
    expiresAt: instant('expires_at').notNull(),
    consumedAt: instant('consumed_at'),
    createdAt: createdAt(),
  },
  (t) => [index('confirmations_user_idx').on(t.userId)],
);

export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    /** A confirmation buys at most one order; the unique constraint is the last line of defence. */
    confirmationId: text('confirmation_id').notNull().unique(),
    status: orderStatusEnum('status').notNull(),
    total: integer('total').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    addressLine: text('address_line').notNull(),
    placedAt: instant('placed_at').notNull(),
    acceptAt: instant('accept_at').notNull(),
    prepareAt: instant('prepare_at').notNull(),
    dispatchAt: instant('dispatch_at').notNull(),
    deliverAt: instant('deliver_at').notNull(),
    cancelledAt: instant('cancelled_at'),
    cancelReason: text('cancel_reason'),
  },
  (t) => [
    index('orders_user_idx').on(t.userId, t.placedAt),
    index('orders_active_idx').on(t.status).where(sql`${t.status} not in ('DELIVERED', 'CANCELLED')`),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    dishId: text('dish_id').notNull(),
    /** Snapshotted, so a later menu change cannot rewrite history. */
    name: text('name').notNull(),
    unitPrice: integer('unit_price').notNull(),
    quantity: integer('quantity').notNull(),
    addedBy: text('added_by'),
  },
  (t) => [index('order_items_order_idx').on(t.orderId)],
);

export const orderEvents = pgTable(
  'order_events',
  {
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: orderStatusEnum('status').notNull(),
    at: instant('at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.status] })],
);

// --- Genie ----------------------------------------------------------------------

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    constraints: jsonb('constraints').$type<ConversationConstraints>().notNull(),
    createdAt: createdAt(),
    updatedAt: instant('updated_at').notNull().defaultNow(),
  },
  (t) => [index('conversations_user_idx').on(t.userId, t.updatedAt)],
);

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['user', 'assistant'] }).notNull(),
    parts: jsonb('parts').$type<StoredMessage['parts']>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('messages_conversation_idx').on(t.conversationId, t.createdAt)],
);

export const agentRuns = pgTable(
  'agent_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    model: text('model').notNull(),
    toolCalls: integer('tool_calls').notNull(),
    inputTokens: integer('input_tokens').notNull(),
    outputTokens: integer('output_tokens').notNull(),
    latencyMs: integer('latency_ms').notNull(),
    outcome: text('outcome', { enum: ['completed', 'failed', 'aborted'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('agent_runs_conversation_idx').on(t.conversationId)],
);

// --- Operations -------------------------------------------------------------------

/** Every time code, not the model, stopped something. Shown to the user as their safety log. */
export const guardrailEvents = pgTable(
  'guardrail_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    source: text('source', { enum: ['mcp', 'genie', 'web'] }).notNull(),
    code: text('code').notNull(),
    message: text('message').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('guardrail_events_user_idx').on(t.userId, t.createdAt)],
);

export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  resetAt: instant('reset_at').notNull(),
});
